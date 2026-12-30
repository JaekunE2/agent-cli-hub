use super::*;
use regex::Regex;
use std::sync::LazyLock;

fn num(raw:&str)->Option<f64>{raw.parse::<f64>().ok().filter(|f|f.is_finite()&&*f>=0.)}
pub(super) fn colab(raw:&[u8])->Option<V>{
    static BAL:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?i)\b(?:balance|remaining|compute\s*units?|ccu)\s*[:=]?\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:compute\s*units?|ccu)\b"
    ).unwrap());
    static RATE:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?i)\b(?:burn\s*rate|consumption\s*rate|rate)\s*[:=]?\s*(\d+(?:\.\d+)?)"
    ).unwrap());
    let text=std::str::from_utf8(raw).ok()?;
    let m=BAL.captures(text)?;
    let value=num(m.get(1).or_else(||m.get(2))?.as_str())?;
    let rate=RATE.captures(text).and_then(|v|num(&v[1]));
    Some(json!({"ok":true,"balance":value,"burnRate":rate,"source":"cli"}))
}
pub(super) fn flow(raw:&[u8],key:&str)->Option<V>{
    let data:V=serde_json::from_slice(raw).ok()?;
    let list=data.as_array().or_else(||data["profiles"].as_array()).or_else(||data["accounts"].as_array())?;
    let mut hits=list.iter().filter(|r|["email","profile","name"].iter()
        .any(|k|text(&r[*k]).trim().eq_ignore_ascii_case(key)));
    let v=&hits.next()?["credits"];
    let n=v.as_f64().or_else(||num(text(v))).filter(|n|*n>=0.&&n.is_finite())?;
    hits.next().is_none().then(||json!({"ok":true,"balance":n}))
}
#[test]
fn agy_credit_parser_isolates_profiles(){
    let data=br#"[{"email":"a@b.test","credits":271},{"email":"c@d.test","credits":10}]"#;
    assert_eq!(flow(data,"c@d.test").unwrap()["balance"],10.);
    assert!(flow(data,"missing").is_none());
    let usage=colab(b"20.5 CCU, burn rate=3").unwrap();
    assert_eq!(usage["balance"],20.5);
    assert_eq!(usage["burnRate"],3.);
}

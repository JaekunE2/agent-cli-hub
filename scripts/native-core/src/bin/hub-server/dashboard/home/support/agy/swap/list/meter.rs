use super::*;
pub(super) fn apply(group:&mut V,line:&str)->bool{
    static METER:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"(?i)^(Weekly|5-Hour):\s*(?:\[[^]]*\]\s*)?([0-9.]+)%\s*remaining(?:\s*[·•-]?\s*resets in\s+(.+?)(?:\s*\([^)]+\))?)?$").unwrap());
    static DURATION:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)([0-9]{1,3})\s*([dhm])\b").unwrap());
    let Some(m)=METER.captures(line)else{return false};
    if group.is_null(){return true}
    let Ok(p)=m[2].parse::<f64>()else{return true};
    if !(0.0..=100.0).contains(&p){return true}
    let five=m[1].starts_with('5');
    parse::bucket(group,if five{"5h"}else{"weekly"},p,"");
    if let Some(span)=m.get(3).map(|s|s.as_str()).filter(|s|s.len()<=40){
        let mut parts=vec![];
        let mut mins=0;
        for cap in DURATION.captures_iter(span){
            let n=cap[1].parse::<i64>().unwrap_or(0);
            let u=cap[2].to_ascii_lowercase();
            mins+=n*match u.as_str(){"d"=>1440,"h"=>60,_=>1};
            parts.push(format!("{n}{u}"));
        }
        let k=if five{"fiveH"}else{"weekly"};
        if (1..=525600).contains(&mins){
            let date=chrono::Utc::now()+chrono::Duration::minutes(mins);
            group[format!("{k}ResetAt")]=json!(date.to_rfc3339());
            group[format!("{k}Reset")]=json!(parts.join(" "));
        }
    }
    true
}

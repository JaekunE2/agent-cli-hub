use super::*;
use std::path::PathBuf;

fn bad()->Problem{invalid("CHBook 연결 및 어댑터 설정을 확인하세요.")}
pub fn paths()->Result<[PathBuf;2]>{
    let home=std::env::var_os(if cfg!(windows){"USERPROFILE"}else{"HOME"}).ok_or_else(bad)?;
    Ok([PathBuf::from(home).join(".agent-cli-hub/chbook.json"),"data/chbook.json".into()])
}
pub fn scope()->Result<String>{
    for path in paths()?{
        if !crate::settings::check(path.parent().ok_or_else(bad)?,true).map_err(|_|bad())?{continue}
        let Some(cfg)=native_events::feed::read(&path).map_err(invalid)? else{continue};
        let mut url=cfg["url"].as_str().filter(|v|!v.is_empty()).ok_or_else(bad)?.to_owned();
        let a=&cfg["adapter"];
        if a["kind"]=="custom"{
            let mut routes=json!({"kind":"custom"});
            for k in ["health","identity","posts","replies"]{
                let r=a[k].as_str().ok_or_else(bad)?.trim();
                if r.len()>160||!r.starts_with('/')||!r[1..].split('/').all(|v|
                    !v.is_empty()&&v.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-')){return Err(bad())}
                routes[k]=json!(r);
            }
            url.push('#');
            url.push_str(&routes.to_string());
        }else if !a.is_null()&&a!="chbook"&&a["kind"]!="chbook"{return Err(bad())}
        return Ok(storage::digest(url.as_bytes()))
    }
    Err(bad())
}
pub fn file(s:&V)->Result<PathBuf>{
    let key=s["eventBoard"].as_str().filter(|v|v.len()==64&&v.bytes().all(|b|b.is_ascii_hexdigit())).ok_or_else(bad)?;
    Ok(format!("data/chbook-activity-{key}.json").into())
}

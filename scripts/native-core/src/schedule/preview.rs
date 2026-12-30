use super::*;
pub fn normalize(t:&V,now:i64)->Result<V>{
    match t["kind"].as_str(){
        Some("event")=>{
            let event=t["event"].as_str().unwrap_or("");
            let target=t["target"].as_str().unwrap_or("").trim();
            let bad="이벤트 대상을 확인하세요.";
            if target.encode_utf16().count()>512{return Err(bad)}
            match event{
                "file" if std::path::Path::new(target).is_absolute()&&
                    !target.starts_with([ '\\','/' ])&&!target.contains('\0')=>{},
                "succeeded"|"failed"|"agent"|"issues"|"mrs" if !target.is_empty()=>{},
                "gpu"|"error"|"chbook"=>{},
                _=>return Err(bad)
            }
            Ok(json!({"kind":"event","event":event,"target":target}))
        }
        Some("interval")=>Ok(json!({"kind":"interval","everyMinutes":t["everyMinutes"],"anchorAt":iso(now)?})),
        _=>Ok(json!({"kind":t["kind"],"expression":t["expression"],"timeZone":t["timeZone"]}))
    }
}
pub fn times(t:&V,now:i64)->Result<V>{
    let trigger=normalize(t,now)?;
    let mut cursor=now;
    let mut times=vec![];
    if trigger["kind"]!="event"{
        for _ in 0..5{
            cursor=slot(&trigger,cursor,None,false)?.ok_or("No occurrence")?;
            times.push(iso(cursor)?);
        }
    }
    Ok(json!({"now":iso(now)?,"nextRunAts":times}))
}

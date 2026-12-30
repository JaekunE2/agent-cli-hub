use super::*;
use std::io::{BufRead,BufReader,Read};

// The PID alone is reusable. Require the first user event in this generation.
pub(super) fn matches(src:&Source,p:&V)->Option<()>{
    let mut input=BufReader::new(crate::history::agy::live(&src.path)?).take(4*1024*1024);
    let mut line=vec![];
    let sent=p["at"].as_i64()?;
    let start=p["spawned"].as_i64()?;
    if start>sent||start<0{return None}
    for _ in 0..128{
        line.clear();
        input.read_until(b'\n',&mut line).ok()?;
        if !line.ends_with(b"\n"){return None}
        let event:V=serde_json::from_slice(&line).ok()?;
        match event["type"].as_str()?{
            "SYSTEM_MESSAGE" if event["content"].as_str()?.contains("sender=")=>return None,
            "PLANNER_RESPONSE"=>return None,
            "USER_INPUT"=>{},
            _=>continue
        }
        let at=chrono::DateTime::parse_from_rfc3339(event["created_at"].as_str()?).ok()?.timestamp_millis();
        let text=crate::history::agy::user(event["content"].as_str()?);
        return (at>=start&&at>=sent-1000&&at<=sent.checked_add(60000)?&&
            !text.is_empty()&&p["hash"]==fingerprint::proof(text,"")).then_some(())
    }
    None
}

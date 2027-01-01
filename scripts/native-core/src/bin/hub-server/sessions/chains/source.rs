use super::*;
use crate::history;
use std::io::{Read,Seek,SeekFrom};
mod claude;
pub fn idle(t:&V)->bool{
    t["status"]!="busy"&&t["queuedChatCount"]==0&&t["startupBlock"].is_null()&&
        ["turnAborted","turnActive","needsInput","startupHandling","dispatchPending"].iter().all(|k|t[*k]!=true)&&
        t["turnStoppedAt"].as_u64().unwrap_or(0)<t["lastInputAt"].as_u64().unwrap_or(0).max(1)
}
pub fn last(t:&V,since:u64,token:&str)->Option<String>{
    if !idle(t){return None}
    let sid=text(&t["sessionId"]);
    let src=history::catalog::current(sid).or_else(||{
        if t["agent"]=="claude"{claude::pending(sid)}else{None}
    })?;
    if src.agent!=text(&t["agent"]){return None}
    let mut file=src.file()?;
    let n=file.metadata().ok()?.len();
    let pos=n.saturating_sub(512*1024);
    file.seek(SeekFrom::Start(pos)).ok()?;
    let mut buf=Vec::new();
    file.take(n-pos+1).read_to_end(&mut buf).ok()?;
    if buf.len() as u64!=n-pos||!buf.ends_with(b"\n"){return None}
    let mut info=history::parse::Info::default();
    let floor=since.max(t["lastInputAt"].as_u64().unwrap_or(0));
    for line in buf.split(|b|*b==b'\n').rev().filter(|l|!l.is_empty()).take(96){
        let e=serde_json::from_slice::<V>(line).ok()?;
        if e["isApiErrorMessage"]==true||!e["error"].is_null()||e["apiErrorStatus"].is_number()||
            matches!(text(&e["payload"]["type"]),"turn_aborted"|"task_started"|"error"|"function_call"|"custom_tool_call"){return None}
        let Some(m)=history::parse::event(src.agent,&e,&mut info,false,512*1024)else{continue};
        if m["role"]!="assistant"||!crate::project_memory::finished(src.agent,&e){return None}
        let at=chrono::DateTime::parse_from_rfc3339(text(&m["ts"])).ok()?.timestamp_millis() as u64;
        if at<=floor||at>now()+1000{return None}
        if src.agent=="claude"{claude::verify(t,&e)?;}
        let reply=crate::redaction::clean(text(&m["text"]).trim(),token);
        return (!reply.is_empty()&&!reply.starts_with('⚙')).then(||cut(&reply,4000))
    }
    None
}

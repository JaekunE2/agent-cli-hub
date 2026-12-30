use super::*;
use crate::history;
use std::io::{Read,Seek,SeekFrom};
pub(in crate::projects) fn extract(t:&V,token:&str)->Option<V>{read(t,token,false)}
pub(super) fn read(t:&V,token:&str,track:bool)->Option<V>{
    let sid=text(&t["sessionId"]);
    if !history::files::valid(sid)||history::policy::read()?.hidden.contains(sid)||
        history::policy::archived()?.contains(sid){return None}
    if t["needsInput"]==true||!text(&t["startupBlock"]).is_empty(){
        return Some(json!({"waiting":"작업 대화에서 요청을 확인하세요."}))
    }
    if t["status"]=="busy"&&t["exited"].is_null(){return Some(json!({"resumed":true}))}
    let at=|k:&str|t[k].as_u64().unwrap_or_default();
    if at("turnStoppedAt")>=at("lastInputAt").max(1)||t["turnAborted"]==true{
        return Some(json!({"failed":"작업이 중단되었습니다. 대화를 확인하세요."}))
    }
    if !t["exited"].is_null()&&t["exited"]!=0{
        return Some(json!({"failed":"작업 터미널이 종료되었습니다. 실행 기록을 확인하세요."}))
    }
    if t["exited"].is_null()&&crate::projects::plan::collab::pending(t){
        return Some(json!({"waiting":"협업 메시지 수신 또는 답변을 기다리고 있습니다."}))
    }
    let src=history::catalog::lookup(sid)?;
    if src.agent!=text(&t["agent"]){return None}
    let mut file=src.file()?;
    let len=file.metadata().ok()?.len();
    let size=len.min(1024*1024);
    file.seek(SeekFrom::Start(len-size)).ok()?;
    let mut bytes=vec![];
    (&mut file).take(size).read_to_end(&mut bytes).ok()?;
    if file.metadata().ok()?.len()!=len||!bytes.ends_with(b"\n"){return None}
    let since=at("lastInputAt").max(at("startedAt"));
    let mut info=history::parse::Info::default();
    let mut lines=bytes.split(|v|*v==b'\n').rev().filter(|l|!l.is_empty()).take(120);
    while let Some(line)=lines.next(){
        let Ok(e)=serde_json::from_slice::<V>(line)else{continue};
        let Some(row)=history::parse::event(src.agent,&e,&mut info,false,1024*1024)else{continue};
        if row["role"]=="user"{return None}
        if row["role"]!="assistant"||!crate::project_memory::finished(src.agent,&e){continue}
        let ts=chrono::DateTime::parse_from_rfc3339(text(&row["ts"])).ok()?.timestamp_millis();
        if ts<since as i64{return None}
        let answer=crate::redaction::clean(text(&row["text"]).trim(),token);
        if answer.is_empty()||answer.starts_with('⚙'){return None}
        return Some(json!({"answer":answer,"at":ts,"replyChanges":if track{changes::finish(t,&row,lines)}else{None}}))
    }
    None
}

use super::*;
use crate::history;
use std::io::{Read,Seek,SeekFrom};
pub(super) fn matches(p:&V,t:&V,term:&V)->Option<()>{
    let sid=text(&t["lastSessionId"]);
    let agent=text(&term["agent"]);
    let auth=history::policy::read()?;
    if auth.owners.get(sid)?!=text(&p["id"])||auth.hidden.contains(sid){return None}
    let (kind,dir)=history::resume_source(sid)?;
    let cwd=writer::folder(p,t)?;
    if agent!=kind||std::path::Path::new(&dir)!=cwd||std::path::Path::new(text(&term["cwd"]))!=cwd{return None}
    let src=history::catalog::lookup(sid)?;
    let mut f=src.file()?;
    let len=f.metadata().ok()?.len();
    let size=len.min(1024*1024);
    f.seek(SeekFrom::Start(len-size)).ok()?;
    let mut buf=vec![];
    f.take(size).read_to_end(&mut buf).ok()?;
    if !buf.ends_with(b"\n")||src.file()?.metadata().ok()?.len()!=len{return None}
    let mut info=history::parse::Info::default();
    for line in buf.split(|x|*x==b'\n').rev().filter(|v|!v.is_empty()).take(120){
        let e:V=serde_json::from_slice(line).ok()?;
        let Some(m)=history::parse::event(agent,&e,&mut info,false,1048576)else{continue};
        if m["role"]=="assistant"{return None}
        if m["role"]!="user"{continue}
        let at=chrono::DateTime::parse_from_rfc3339(text(&m["ts"])).ok()?.timestamp_millis();
        if at<term["startedAt"].as_i64()?||at<term["lastInputAt"].as_i64()?.saturating_sub(1000){return None}
        return (t["lastRun"]["promptDigest"]==guard::fingerprint(&m["text"])).then_some(())
    }
    None
}

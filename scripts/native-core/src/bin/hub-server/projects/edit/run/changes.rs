use super::*;
use crate::{git_review::reply_changes as git,history};
use std::sync::{LazyLock,Mutex as StdMutex};
mod active;
#[cfg(test)] mod tests;
mod results;
pub(in crate::projects) use active::{before,cancel,finish};
pub(in crate::projects) use results::{read,identify};
pub(super) use results::attach;
type Key=(String,u64);
struct Entry{
    session:String,request:String,prompt:String,at:u64,
    capture:git::Capture,
}
static JOBS:LazyLock<StdMutex<HashMap<Key,Entry>>>=LazyLock::new(Default::default);
fn fingerprint(body:&str)->String{
    crate::schedule::storage::digest(body.replace("\r\n","\n").trim().as_bytes())
}
fn key(v:&V)->Option<Key>{
    Some((v.get("termId").unwrap_or(&v["id"]).as_str()?.into(),v["startedAt"].as_u64()?))
}
pub(in crate::projects) fn eligible(p:&V,t:&V,term:&V)->bool{
    if term["status"]!="idle"||term["needsInput"]==true||term["queuedChatCount"]!=0||
        t["writePaths"].as_array().is_some_and(Vec::is_empty)||term["projectTask"]["readOnly"]==true{return false}
    let Some(dir)=chat_folder(p,t)else{return false};
    std::path::Path::new(text(&term["cwd"]))==dir
}
fn capture(v:V)->Option<Entry>{
    let data=history::policy::load("data/projects.json")?;
    let (i,j)=record::find(&data,&v).ok()?;
    let p=&data["projects"][i];
    let t=&p["tasks"][j];
    let r=&t["lastRun"];
    if t["lastSessionId"]!=v["sessionId"]||r["termId"]!=v["termId"]||r["startedAt"]!=v["startedAt"]{return None}
    let folder=chat_folder(p,t)?;
    let capture=git::begin(folder.to_str()?)?;
    Some(Entry{session:text(&v["sessionId"]).into(),request:text(&v["requestId"]).into(),
        prompt:text(&v["prompt"]).into(),at:now(),capture})
}

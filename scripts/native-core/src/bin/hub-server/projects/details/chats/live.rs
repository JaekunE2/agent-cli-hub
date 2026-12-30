use super::*;
use std::{collections::HashMap,sync::{Mutex,LazyLock}};
use crate::structured::task::Task;
type Key=(String,String);
static ACTIVE:LazyLock<Mutex<HashMap<Key,(V,Task)>>>=LazyLock::new(Mutex::default);
pub(super) struct Lease(Key);
impl Drop for Lease{fn drop(&mut self){if let Ok(mut a)=ACTIVE.lock(){a.remove(&self.0);}}}
pub(super) fn start(p:&str,t:&str,c:&V,id:&str,task:&Task)->Checked<Lease>{
    let key=(p.to_owned(),t.to_owned());
    let mut a=ACTIVE.lock().map_err(|_|failed())?;
    if a.contains_key(&key){return Err(conflict())}
    a.insert(key.clone(),(json!({"chatId":c["id"],"requestId":id,"agent":c["agent"],
        "startedAt":now(),"stage":"CLI 응답 생성 중…","logs":[]}),task.clone()));
    Ok(Lease(key))
}
pub(super) fn running(p:&str,t:&str,c:&V)->bool{
    ACTIVE.lock().ok().is_some_and(|a|a.get(&(p.to_owned(),t.to_owned()))
        .is_some_and(|(info,_)|info["chatId"]==c["id"]))
}
pub(super) fn read(p:&str,t:&str)->Option<V>{
    let (mut info,task)=ACTIVE.lock().ok()?.get(&(p.to_owned(),t.to_owned()))?.clone();
    let reply=task.preview();
    if !reply.is_empty(){info["reply"]=json!(reply)}
    Some(info)
}
pub(super) fn apply(v:&mut V,active:&V){
    if active.is_null(){return}
    let id=&active["requestId"];
    if v["receipt"]["id"]==*id{v["receipt"]["state"]=json!("running")}
    if let Some(chats)=v["chats"].as_array_mut(){
        for c in chats.iter_mut().filter(|c|c["id"]==active["chatId"]){
            if let Some(msgs)=c["messages"].as_array_mut(){
                for m in msgs.iter_mut().filter(|m|m["turn"]["id"]==*id){m["turn"]["state"]=json!("running")}
            }
        }
    }
}

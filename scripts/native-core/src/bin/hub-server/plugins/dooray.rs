use super::*;
use std::sync::OnceLock;
mod parse;
mod source;
#[cfg(test)]
mod tests;
static C:OnceLock<V>=OnceLock::new();
static CACHE:Mutex<Option<V>>=Mutex::new(None);
static BUSY:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
pub(super) fn init(cfg:&V){
    if cfg["dooray"].is_object()&&["base","calendarFile","feed"].iter().any(|k|!text(&cfg["dooray"][*k]).is_empty()){
        let _=C.set(cfg["dooray"].clone());
    }
}
pub(super) fn enabled()->bool{C.get().is_some()}
pub(crate) async fn prepare(refresh:bool){
    let Some(c)=C.get()else{return};
    let _guard=BUSY.lock().await;
    let at=crate::usage::millis();
    if !refresh&&CACHE.lock().ok().and_then(|g|g.as_ref().and_then(|data|data["at"].as_i64()))
        .is_some_and(|ms|at.saturating_sub(ms)<600000){return}
    let result=source::load(c).await;
    if let Ok(mut slot)=CACHE.lock(){
        let mut state=match result{
            Ok(data)=>data,
            Err(e)=>{
                let mut old=slot.take().unwrap_or_else(||json!({"events":[],"calendars":[]}));
                old["error"]=json!(e.1);
                old
            }
        };
        state["at"]=json!(at);
        *slot=Some(state);
    }
}
pub(crate) fn merge(items:&mut Vec<V>)->V{
    let Ok(cache)=CACHE.lock()else{return json!([])};
    let Some(d)=cache.as_ref()else{return json!([])};
    let events=rows(&d["events"]);
    items.extend_from_slice(events);
    json!([{"id":"dooray","label":"두레이","cls":"ck-d","at":d["at"],
        "count":events.len(),"error":d["error"],"calendars":d["calendars"]}])
}

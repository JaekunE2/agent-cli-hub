use super::{events,receipts,settings,Hub};
use axum::{extract::State,http::StatusCode,Json};
use serde_json::{json,Value as V};
use std::{fs,io::Write,path::Path,sync::Mutex};
static CACHE:Mutex<Option<V>>=Mutex::new(None);

fn load()->Option<V>{
    let file=Path::new("data/term-seen.json");
    if !settings::check(Path::new("data"),true).ok()?||!settings::check(file,false).ok()?{return Some(json!({}))}
    let raw=fs::read_to_string(file).ok()?;
    let map:V=serde_json::from_str(raw.trim_start_matches('\u{feff}')).ok()?;
    map.as_object()?.values().all(|v|receipts::ts(v)>0).then_some(map)
}
pub fn decorate(mut terms:Vec<V>)->(Vec<V>,bool){
    crate::history::observed::annotate(&mut terms);
    let Ok(mut guard)=CACHE.lock() else{return (terms,false)};
    if guard.is_none(){*guard=load()}
    let Some(data)=guard.as_ref() else{return (terms,false)};
    for t in &mut terms{receipts::decorate(data,t)}
    (terms,true)
}
fn persist(data:&V)->Option<()>{
    let dir=Path::new("data");
    let file=dir.join("term-seen.json");
    if !settings::check(dir,true).ok()?{fs::create_dir(dir).ok()?}
    settings::check(&file,false).ok()?;
    let bytes=serde_json::to_vec(data).ok()?;
    if bytes.len()>1024*1024{return None}
    let mut tmp=tempfile::NamedTempFile::new_in(dir).ok()?;
    tmp.write_all(&bytes).ok()?;
    tmp.persist(file).ok()?;
    Some(())
}
fn commit(mut terms:Vec<V>,b:V,manual:bool,bus:events::Bus)->Result<V,u16>{
    if manual||b.get("doneAt").is_some()||b["items"].is_array(){crate::history::observed::annotate(&mut terms)}
    let mut guard=CACHE.lock().map_err(|_|500u16)?;
    if guard.is_none(){*guard=load()}
    let old=guard.as_ref().ok_or(500u16)?;
    let (next,mut event)=receipts::apply(old,&terms,&b,manual,crate::usage::millis() as u64)?;
    if next!=*old{
        persist(&next).ok_or(500u16)?;
        *guard=Some(next);
        events::publish(&bus,"term-seen",&event);
    }
    if let Some(at)=event.get("at").cloned(){event["seenAt"]=at}
    event["ok"]=json!(true);
    Ok(event)
}
mod route;
pub use route::write;

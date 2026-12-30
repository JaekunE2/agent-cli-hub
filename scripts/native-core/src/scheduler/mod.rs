use serde_json::{json,Value as V};
use crate::schedule::{iso,slot,preview};
use std::collections::HashSet;
use napi_derive::napi;
type Result<T>=std::result::Result<T,&'static str>;
mod input;
mod store;
mod retention;
mod links;
mod retry;
mod runs;
mod events;
mod due;
mod context;
mod account;
mod feed;
mod output;
mod failure;
mod archive;
mod delivery;
mod chat;
fn rows(a:&V)->&[V]{a.as_array().map(Vec::as_slice).unwrap_or_default()}
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn yes(v:&V)->bool{!v.is_null()&&v!=false&&v!=0&&v!=""}
fn number(v:&V)->Result<i64>{v.as_i64().ok_or("Invalid time")}
fn call(op:&str,b:&V)->Result<V>{
    let t=&b["trigger"];
    match op{
        "archive"=>archive::action(b),
        "failure"=>Ok(failure::classify(b)),
        "feed"=>Ok(json!(feed::values(text(&b["event"]),b)?)),
        "account"=>Ok(account::choose(b)),
        "chat"=>Ok(chat::step(b)),
        "delivery"=>Ok(delivery::action(b)),
        "completed"=>Ok(delivery::completed(b)),
        "context"=>Ok(context::resolve(&b["target"],&b["project"])),
        "slot"=>Ok(json!(slot(t,number(&b["from"])?,b["through"].as_i64(),b["distant"]==true)?)),
        "normalize"=>{
            let now=number(&b["now"])?;
            let normalized=preview::normalize(t,now)?;
            if normalized["kind"]!="event"{slot(&normalized,now,None,false)?;}
            Ok(normalized)
        }
        "preview"=>preview::times(t,number(&b["now"])?),
        "validate"=>links::validate(&b["item"],rows(&b["items"])),
        "retry"=>Ok(retry::eligible(b)),
        "admit"=>runs::admit(b),
        "finish"=>runs::finish(b),
        "events"=>events::poll(b),
        "view"=>Ok(crate::schedule::view::item(&b["row"],b["local"]==true)),
        "run"=>Ok(crate::schedule::view::run(&b["row"],b["local"]==true)),
        "page"=>crate::schedule::view::history::page(rows(&b["rows"]).iter(),b["limit"].as_str(),b["before"].as_str(),b["local"]==true),
        "prune"=>retention::prune(b),
        "due"=>due::collect(b),
        _=>Err("Invalid schedule operation")
    }
}
#[napi]
pub fn schedule_decision(op:String,raw:String)->napi::Result<String>{
    let data:V=serde_json::from_str(&raw).map_err(|_|napi::Error::from_reason("Invalid schedule input"))?;
    Ok(match call(&op,&data){
        Ok(result)=>json!({"result":result}),Err(error)=>json!({"error":error})
    }.to_string())
}
#[napi]
pub fn owns_slot(status:String,reason:String)->bool{
    matches!(status.as_str(),"starting"|"running")||(status=="interrupted"&&reason=="WORKER_UNCERTAIN")
}
fn occupied(run:&V)->bool{owns_slot(text(&run["status"]).into(),text(&run["reason"]).into())}
#[napi]
pub async fn schedule_files(dir:String)->napi::Result<Vec<String>>{
    tokio::task::spawn_blocking(move||events::files(dir)).await
        .map_err(|_|napi::Error::from_reason("Directory scan failed"))?
        .map_err(napi::Error::from_reason)
}
#[napi]
pub async fn schedule_gpu(dir:String,port:u16)->napi::Result<Vec<String>>{
    let path=std::path::Path::new(&dir).join(feed::queue(port));
    tokio::task::spawn_blocking(move||{
        match feed::read(&path)?{Some(data)=>feed::values("gpu",&data),None=>Ok(vec![])}
    }).await.map_err(|_|napi::Error::from_reason("GPU queue unavailable"))?.map_err(napi::Error::from_reason)
}

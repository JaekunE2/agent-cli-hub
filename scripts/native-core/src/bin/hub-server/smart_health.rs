use crate::Hub;
use axum::{extract::{Query,State},http::StatusCode,Json};
use serde_json::{Value,json};
use std::{collections::HashMap,time::Duration};
type Reply=(StatusCode,Json<Value>);
type Params=HashMap<String,String>;

fn disk(boot:i64)->(String,bool){
    let changed=std::env::current_exe().ok().and_then(|p|std::fs::metadata(p).ok())
        .and_then(|m|m.modified().ok()).and_then(|ts|ts.duration_since(std::time::UNIX_EPOCH).ok())
        .is_none_or(|d|d.as_millis()>boot.max(0) as u128);
    (crate::store::hub_version(),changed)
}
async fn terminal(h:&Hub,q:&Params)->Option<&'static str>{
    let id=q.get("term")?;
    if id.is_empty()||id.len()>24||!id.bytes().all(|b|b.is_ascii_digit()){return None}
    let start=q.get("startedAt")?.parse::<u64>().ok().filter(|n|*n>0)?;
    let was=tokio::time::timeout(Duration::from_secs(2),h.host.check_term(&h.auth.token,id)).await.ok()??;
    let row=was["terms"].as_array()?.iter().find(|t|t["id"]==*id&&t["startedAt"]==start)?;
    match row.get("exited")?{
        Value::Null=>Some("alive"),Value::Number(_)=>Some("exited"),_=>None
    }
}
pub async fn get(State(h):State<Hub>,Query(q):Query<Params>)->Reply{
    let boot=h.boot_ms;
    let running=include_str!("../../../../../VERSION").trim().trim_start_matches(['v','V']);
    let (state,terminal)=tokio::join!(tokio::task::spawn_blocking(move||disk(boot)),terminal(&h,&q));
    let (disk,changed)=state.unwrap_or_else(|_|(String::new(),true));
    let (relay,external)=h.relay.connection(q.get("route").map(String::as_str));
    (StatusCode::OK,Json(json!({"ok":true,"startedAt":boot,"running":running,"disk":disk,
        "changed":u8::from(changed),"restart":changed||running!=disk,
        "relay":relay,"external":external,"terminal":terminal})))
}

use crate::{Hub,auth,chat::disk,library::files,schedule::storage::digest};
use axum::{extract::{Query,State},http::{HeaderMap,StatusCode},Json};
use serde_json::{Value as V,json};
use std::{path::{Path,PathBuf},collections::HashMap};
use tokio::task::spawn_blocking;
mod receipt;
mod recovery;
pub(crate) mod adapters;
mod prepare;
#[cfg(windows)]pub(crate) mod external;
pub(crate) use prepare::env::variables as child_env;
pub(crate) use prepare::{wake_session,terminal_id,remote_args,terminal_kinds};
mod host;
pub(crate) mod isolation;
pub(crate) use prepare::lineage::verify as verify_lineage;
pub(crate) use host::start as start_pty;
pub(crate) fn project(mut b:V,read_only:bool,port:u16)->ResultV{
    prepare::validate(&b,false)?;
    if b["isolateWorktree"]==true||!matches!(text(&b["kind"]),"codex"|"claude"|"agy")||b["skipPermissions"]==true{return Err(invalid())}
    b["readOnly"]=json!(read_only);
    prepare::spec(&b,&V::Null,None,port)
}
type Reply=(StatusCode,Json<V>);
type ResultV=Result<V,Reply>;
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn error(code:&str,msg:&str)->Reply{
    (StatusCode::CONFLICT,Json(json!({"ok":false,"code":code,"error":msg,"delivery":"not-sent"})))
}
fn changed()->Reply{error("TERMINAL_CHANGED","기존 터미널이 닫혔거나 변경되었습니다. 세션 목록을 확인하세요.")}
fn invalid()->Reply{error("INVALID_LAUNCH","실행할 CLI와 세션 설정을 확인하세요.")}
fn uncertain()->Reply{
    (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"ok":false,"code":"DELIVERY_UNKNOWN",
        "delivery":"unconfirmed","error":"세션 시작 여부를 확인하지 못했습니다. 세션 목록을 확인하세요."})))
}
fn local(h:&HeaderMap)->bool{
    crate::schedule_read::local(h)&&!h.contains_key("x-hub-relay-role")&&!h.contains_key("cf-connecting-ip")
}
pub async fn start(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return forbidden()}
    run(h,b,true,false,false).await
}
pub async fn lookup(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<HashMap<String,String>>,Json(b):Json<V>)->Reply{
    if !local(&headers){return forbidden()}
    run(h,b,false,q.get("poll").is_some_and(|v|v=="1"),false).await
}
fn forbidden()->Reply{(StatusCode::FORBIDDEN,Json(json!({"ok":false,"delivery":"not-sent","error":"Local access required"})))}
pub(crate) async fn run(h:Hub,mut b:V,start:bool,poll:bool,relay:bool)->Reply{
    if !h.host.launch{return error("PTY_UPDATE","터미널 호스트 업데이트가 필요합니다.")}
    if !b.is_object()||b["admin"]==true||relay&&b.get("remoteHost").is_some(){
        return invalid()
    }
    if relay&&text(&b["account"]).starts_with("acct-"){
        let (agent,id)=(text(&b["kind"]).to_owned(),text(&b["account"]).to_owned());
        let Ok(Some(key))=spawn_blocking(move||crate::store::accounts::resolve(&agent,&id)).await else{return invalid()};
        b["account"]=key.into();
    }
    let debug=!relay&&b["kind"]=="cmd"&&b["debugPython"]==true;
    let result=tokio::spawn(async move{receipt::handle(h,b,start,poll,relay).await}).await;
    match result{
        Ok(Ok(mut term))=>{
            if debug{term["debugPython"]=spawn_blocking(crate::remote::debug_python).await.unwrap_or(json!("python"))}
            if relay{crate::relay::redact(&mut term)}
            (StatusCode::OK,Json(term))
        }
        Ok(Err(e))=>e,Err(_)=>uncertain()
    }
}

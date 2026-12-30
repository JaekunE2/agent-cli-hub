use crate::{Hub,library::files,schedule::storage::digest};
use axum::{extract::{State,Query},http::{HeaderMap,StatusCode},Json};
use serde_json::{Value as V,json};
use std::{collections::HashMap,path::PathBuf};
type Reply=(StatusCode,Json<V>);
type Params=HashMap<String,String>;
mod receipt;
pub(crate) mod console;
pub(crate) mod disk;
mod dispatch;

fn fail(code:&str,error:&str)->Reply{
    (StatusCode::CONFLICT,Json(json!({"ok":false,"code":code,"error":error,"delivery":"not-sent"})))
}
fn unknown()->Reply{
    (StatusCode::CONFLICT,Json(json!({"ok":false,"code":"DELIVERY_UNKNOWN","delivery":"unconfirmed",
        "error":"접수 여부를 확인하지 못했습니다. 다시 보내기 전에 대화 기록을 확인하세요."})))
}
fn forbidden()->Reply{(StatusCode::FORBIDDEN,Json(json!({"ok":false,"error":"Local access required"})))}
pub async fn send(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::schedule_read::local(&headers){return forbidden()}
    if b["cooperate"].as_str().is_some_and(|mode|!mode.is_empty())&&!crate::sessions::local(&headers){return forbidden()}
    run(h,"send",b,false).await
}
pub async fn receipt(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::schedule_read::local(&headers){return forbidden()}
    run(h,"receipt",b,q.get("poll").is_some_and(|s|s=="1")).await
}
pub async fn console_receipt(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::schedule_read::local(&headers){return forbidden()}
    run(h,"console-receipt",b,q.get("poll").is_some_and(|s|s=="1")).await
}
pub async fn list(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::schedule_read::local(&headers){return forbidden()}
    run(h,"list",json!(q),false).await
}
pub async fn change(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::schedule_read::local(&headers){return forbidden()}
    run(h,"change",b,false).await
}
pub async fn run(h:Hub,op:&'static str,b:V,poll:bool)->Reply{
    if !b.is_object(){return fail("INVALID_INPUT","전송 요청을 확인하세요.")}
    // Finish the receipt even when a phone disconnects while the PTY accepts input.
    tokio::spawn(async move{
        if matches!(op,"receipt"|"console-receipt")||matches!(op,"send"|"console-send")&&b.get("deliveryId").is_some(){
            receipt::handle(h,b,op,poll).await
        }else if op=="console-send"{
            console::direct(h,b).await
        }else{
            dispatch::request(h,op,b,None).await
        }
    }).await.unwrap_or_else(|_|unknown())
}

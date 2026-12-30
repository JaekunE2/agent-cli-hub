use axum::{http::{HeaderMap,StatusCode as Code},extract::Query,response::{IntoResponse,Response},Json};
use serde_json::{json,Value as V};
use std::{collections::HashMap,sync::{Arc,Mutex,LazyLock}};
mod adb;
mod control;
mod input;
mod sessions;
pub(crate) mod relay;
#[cfg(test)]mod tests;
type Result<T>=std::result::Result<T,&'static str>;
const LIMIT:&str="직전 기기 요청을 처리 중입니다.";
const INVALID:&str="지원하지 않는 기기 조작입니다.";
enum Reply{Data(V),Png(Vec<u8>)}
type ReplyResult=std::result::Result<Reply,(Code,&'static str)>;

async fn run(hud:bool,remote:bool,b:V)->ReplyResult{
    static SLOTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(8);
    let slot=SLOTS.try_acquire().map_err(|_|(Code::TOO_MANY_REQUESTS,LIMIT))?;
    let res=tokio::task::spawn_blocking(move||{
        let _task=slot;
        if hud{control::apply(&b).map(Reply::Data)}else{sessions::apply(&b,remote)}
    }).await.map_err(|_|(Code::SERVICE_UNAVAILABLE,INVALID))?;
    res.map_err(|msg|(if hud||msg==INVALID{Code::BAD_REQUEST}else{Code::CONFLICT},msg))
}
fn response(res:ReplyResult)->Response{
    let mut r=match res{
        Ok(Reply::Data(v))=>Json(v).into_response(),
        Ok(Reply::Png(p))=>([("content-type","image/png")],p).into_response(),
        Err((code,msg))=>(code,Json(json!({"error":msg}))).into_response()
    };
    r.headers_mut().insert("cache-control","private, no-store".parse().unwrap());r
}
fn get_body(screen:bool,token:Option<&str>)->V{
    if screen{json!({"action":"frame","token":token})}else{json!({"action":"list"})}
}
fn valid(b:&V)->bool{matches!(b["action"].as_str(),Some("open"|"close"|"input"))}
pub(super) async fn get(Query(q):Query<HashMap<String,String>>,headers:HeaderMap)->Response{
    let token=headers.get("x-device-session").and_then(|h|h.to_str().ok());
    response(run(false,false,get_body(q.contains_key("screen"),token)).await)
}
pub(super) async fn post(Json(b):Json<V>)->Response{
    if !valid(&b){return response(Err((Code::BAD_REQUEST,INVALID)))}
    response(run(false,false,b).await)
}
pub(super) async fn control(Json(b):Json<V>)->Response{response(run(true,false,b).await)}

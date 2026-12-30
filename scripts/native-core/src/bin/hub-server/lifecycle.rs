use crate::{Hub,sessions};
use axum::{extract::{State,OriginalUri,Query},routing::{get,post},Router,http::{StatusCode as Code,HeaderMap},Json};
use serde_json::{Value as V,json};
use std::collections::HashMap;
use tokio::task::spawn_blocking;
mod host;
pub(crate) use host::details as child_summary;
#[cfg(windows)]mod windows;
mod trace;
mod lease;
pub(crate) use lease::reserve_sidechat;
mod action;
mod guard;
#[cfg(windows)] pub(crate) use guard::gpu_usage;
mod wake;
pub(crate) mod switching;
mod recovery;
pub(crate) use recovery::recover;
type Reply=(Code,Json<V>);
type Result<T>=std::result::Result<T,Reply>;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn skip(msg:&str)->Reply{(Code::CONFLICT,Json(json!({"ok":false,"skipped":true,"error":msg})))}
fn denied()->Reply{(Code::FORBIDDEN,Json(json!({"ok":false,"error":"로컬 허브에서만 사용할 수 있습니다."})))}
fn offline()->Reply{(Code::SERVICE_UNAVAILABLE,Json(json!({"ok":false,"error":"터미널 상태를 확인하지 못했습니다. 목록을 다시 확인하세요."})))}
fn done(v:V)->Reply{(Code::OK,Json(v))}
const OPS:[&str;6]=["hibernate-check","hibernate","wake","cleanup","close","discard-unused"];
pub(crate) fn routes()->Router<Hub>{
    let mut r=Router::new().route("/api/switch",post(switching::local))
        .route("/api/term/dedupe",post(dedupe))
        .route("/api/term/children",get(host::children))
        .route("/api/term/send-trace",get(trace::get));
    #[cfg(windows)]{r=r.merge(windows::routes()).route("/api/term/external",post(crate::launch::external::open));}
    for op in OPS{r=r.route(&format!("/api/term/{op}"),post(local))}
    r
}
async fn dedupe(State(h):State<Hub>,headers:HeaderMap)->Reply{
    if !sessions::local(&headers){return denied()}
    match host::call(&h,"","dedupe",&V::Null,&V::Null,false).await{
        Ok(v)=>done(v),Err(e)=>e
    }
}
async fn local(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return denied()}
    dispatch(h,uri.path(),b,Some(headers)).await
}
pub(crate) async fn run(h:Hub,path:&str,b:V,remote:bool)->Reply{
    if !remote{return denied()}
    dispatch(h,path,b,None).await
}
async fn dispatch(h:Hub,path:&str,b:V,headers:Option<HeaderMap>)->Reply{
    let op=path.strip_prefix("/api/term/").unwrap_or("");
    if !OPS.contains(&op)||headers.is_none()&&(op=="hibernate-check"||b.get("deleteSessionId").is_some()){return denied()}
    if !h.host.lifecycle{return skip("터미널 호스트 업데이트가 필요합니다.")}
    let key=op.to_owned();
    let result=tokio::spawn(async move{action::run(h,&key,b,headers).await}).await;
    match result{
        Ok(Ok(v))=>done(v),
        Ok(Err((Code::CONFLICT,Json(e)))) if op=="hibernate-check"=>
            done(json!({"ok":true,"eligible":false,"reason":e["error"]})),
        Ok(Err((Code::CONFLICT|Code::NOT_FOUND,_))) if op=="discard-unused"=>
            done(json!({"ok":true,"removed":false})),
        Ok(Err(e))=>e,
        _=>offline()
    }
}

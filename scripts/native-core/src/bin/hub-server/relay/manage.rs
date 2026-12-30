use super::{Hub,Value,json,Config,Arc,remote};
use axum::{Json,http::{HeaderMap,StatusCode as Code},extract::{State,Query}};
use std::collections::HashMap;
type Params=HashMap<String,String>;
type Fail=(Code,Json<Value>);
type Reply=Result<Json<Value>,Fail>;
fn error(code:Code,msg:&str)->Fail{(code,Json(json!({"ok":false,"error":msg})))}
fn unavailable()->Fail{error(Code::SERVICE_UNAVAILABLE,"릴레이 설정을 확인하세요.")}
fn invalid()->Fail{error(Code::BAD_REQUEST,"릴레이 입력값을 확인하세요.")}
fn failed()->Fail{error(Code::BAD_GATEWAY,"릴레이 서버 응답을 확인하세요.")}
fn local(headers:&HeaderMap)->Result<(),Fail>{
    if !crate::schedule_read::local(headers)||headers.contains_key("x-hub-relay-role"){
        return Err(error(Code::FORBIDDEN,"허브 PC에서만 변경할 수 있습니다."))
    }
    Ok(())
}
fn lock<'a>(h:&'a Hub,headers:&HeaderMap)->Result<tokio::sync::MutexGuard<'a,()>,Fail>{
    local(headers)?;
    h.relay.gate.try_lock().map_err(|_|error(Code::CONFLICT,"릴레이 변경 중입니다."))
}
pub async fn diagnostics(State(h):State<Hub>,headers:HeaderMap)->Reply{
    local(&headers)?;
    Ok(Json(json!({"recent":*h.relay.recent.lock().unwrap()})))
}
pub async fn status(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    let fallback=q.get("view").is_some_and(|v|v=="fallback");
    let Some((c,online))=h.relay.snapshot() else{
        if fallback{return Ok(Json(json!({"ok":true,"enabled":false,"fixedUrl":""})))}
        return Err(unavailable());
    };
    if fallback{return Ok(Json(remote::summary(&c)))}
    local(&headers)?;
    let value=remote::status(&c,&online).await;
    if !h.relay.snapshot().is_some_and(|(now,_)|Arc::ptr_eq(&now,&c)){
        return Err(error(Code::CONFLICT,"릴레이 설정이 변경됐습니다."))
    }
    Ok(Json(value))
}
pub async fn toggle(State(h):State<Hub>,headers:HeaderMap,Json(input):Json<Value>)->Reply{
    tokio::spawn(async move{
        let _guard=lock(&h,&headers)?;
        let (old,online)=h.relay.snapshot().ok_or_else(unavailable)?;
        let enabled=input["enabled"].as_bool().ok_or_else(invalid)?;
        let base=match input.get("relayUrl"){
            None=>old.base.clone(),
            Some(url)=>super::config::endpoint(url.as_str().ok_or_else(invalid)?).ok_or_else(invalid)?,
        };
        if enabled&&base.is_empty(){return Err(invalid())}
        if enabled==old.enabled&&base==old.base{
            return Ok(Json(remote::status(&old,&online).await))
        }
        let next=tokio::task::spawn_blocking(move||old.change(enabled,base))
            .await.ok().flatten().ok_or_else(unavailable)?;
        let ws=if enabled{
            Some(super::connect(&next).await.ok_or_else(||error(Code::BAD_GATEWAY,"새 릴레이 인증 실패 · 기존 설정을 유지했습니다."))?)
        }else{None};
        let saved=tokio::task::spawn_blocking(move||next.save()).await.ok().flatten().ok_or_else(unavailable)?;
        super::install(&h,saved,ws);
        let (cfg,state)=h.relay.snapshot().ok_or_else(unavailable)?;
        Ok(Json(remote::status(&cfg,&state).await))
    }).await.map_err(|_|unavailable())?
}
mod devices;
pub use devices::{pair,revoke};

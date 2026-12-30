use super::config;
use axum::{Json,http::{HeaderMap,StatusCode as Code}};
use serde_json::{Value as V,json};
mod adapter;
pub(super) mod settings;
mod remote;
mod write;
pub(crate) mod activity;
pub async fn paired()->Fail{
    let Some(mut c)=settings::load().await else{return unavailable()};
    let public=adapter::apply(&mut c).is_some()&&reqwest::Url::parse(c["url"].as_str().unwrap_or("")).ok()
        .is_some_and(|u|u.scheme()=="https"&&!matches!(u.host_str(),Some("localhost"|"127.0.0.1"|"[::1]")));
    if !public{c["url"]=json!("")}
    let safe=json!({"url":c["url"],"displayName":c["displayName"],"hubId":c["hubId"]});
    (Code::OK,Json(adapter::view(safe,false,false)))
}
type Fail=(Code,Json<V>);
type Reply=Result<Json<V>,Fail>;
fn error(code:Code,msg:&str)->Fail{(code,Json(json!({"ok":false,"error":msg})))}
fn invalid()->Fail{error(Code::BAD_REQUEST,"게시판 주소와 어댑터 경로를 확인하세요.")}
fn failed()->Fail{error(Code::BAD_GATEWAY,"CHBook 응답을 확인하세요. 기존 설정을 유지했습니다.")}
fn unavailable()->Fail{error(Code::SERVICE_UNAVAILABLE,"CHBook 설정 파일을 확인하세요.")}
fn local(h:&HeaderMap)->Result<(),Fail>{
    if crate::schedule_read::local(h)&&!h.contains_key("x-hub-relay-role"){return Ok(())}
    Err(error(Code::FORBIDDEN,"허브 PC에서만 설정할 수 있습니다."))
}
static WRITE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
fn lock(h:&HeaderMap)->Result<tokio::sync::MutexGuard<'static,()>,Fail>{
    local(h)?;
    WRITE.try_lock().map_err(|_|error(Code::CONFLICT,"게시판 설정 변경 중입니다."))
}
pub async fn get(h:HeaderMap)->Reply{
    local(&h)?;
    let c=settings::load().await.ok_or_else(unavailable)?;
    Ok(Json(adapter::view(c,false,false)))
}
pub async fn set(h:HeaderMap,Json(b):Json<V>)->Reply{write::run(h,b,false).await}
pub async fn reissue(h:HeaderMap)->Reply{write::run(h,json!({}),true).await}
pub async fn preview(h:HeaderMap,Json(mut b):Json<V>)->Reply{
    local(&h)?;
    if !b.is_object(){return Err(invalid())}
    adapter::apply(&mut b).ok_or_else(invalid)?;
    Ok(Json(remote::check(&b).await.ok_or_else(failed)?))
}
pub async fn ping(h:HeaderMap)->Reply{
    local(&h)?;
    let mut c=settings::load().await.ok_or_else(unavailable)?;
    adapter::apply(&mut c).ok_or_else(invalid)?;
    let start=std::time::Instant::now();
    let mut r=remote::health(&c).await.ok_or_else(failed)?;
    r["latencyMs"]=json!(start.elapsed().as_millis());
    Ok(Json(r))
}

use axum::{extract::{State,Query,Path,DefaultBodyLimit},http::{StatusCode as Code,HeaderMap},
    routing::{get,post},Json,Router};
use crate::{Hub,sessions::disk::File};
use serde_json::{Value as V,json};
use std::{collections::HashMap,sync::Mutex};
use tokio::task::spawn_blocking;
mod catalog;
mod calls;
pub(crate) use calls::transcripts as memory_transcripts;
mod telegram;
mod webapps;
pub(crate) mod dooray;
mod drives;
mod cleanup;
mod requests;
mod delta_hub;
pub(crate) mod relay;
pub(crate) use catalog::{asset,tags,init,state};

type Failure=(Code,&'static str);
type Result<T>=std::result::Result<T,Failure>;
type Reply=(Code,Json<V>);
type Params=HashMap<String,String>;
const IO:Failure=(Code::SERVICE_UNAVAILABLE,"플러그인 저장소를 확인하세요. 기존 데이터는 유지했습니다.");
const BAD:Failure=(Code::BAD_REQUEST,"입력 항목을 확인하세요.");
const UNKNOWN:Failure=(Code::NOT_FOUND,"요청한 항목이 없거나 비활성화됐습니다.");
const DENIED:Failure=(Code::FORBIDDEN,"허브 PC에서 확인한 뒤 다시 시도하세요.");
const CONFLICT:Failure=(Code::CONFLICT,"처리 중이거나 변경된 항목입니다. 새로고침 후 확인하세요.");

fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn clean(v:&V,n:usize)->String{
    text(v).replace("\r\n","\n").replace('\r',"\n").trim().chars()
        .filter(|c|!c.is_control()||matches!(c,'\n'|'\t')).take(n).collect()
}
fn now()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}
fn reply(r:Result<V>)->Reply{
    match r{Ok(v)=>(Code::OK,Json(v)),Err((code,error))=>(code,Json(json!({"ok":false,"error":error})))}
}
fn config()->Result<V>{
    let v=File::open("config.json")?.read()?.unwrap_or(json!({}));
    if !v.is_object(){return Err(IO)}
    Ok(v)
}
async fn task<T:Send+'static>(f:impl FnOnce()->Result<T>+Send+'static)->Result<T>{
    spawn_blocking(f).await.map_err(|_|IO)?
}

pub(crate) fn start(h:&Hub){
    telegram::start(h);
    calls::start(h);
    delta_hub::start(h);
    if catalog::enabled("requests"){requests::start(h)}
    if catalog::enabled("hub-cleanup"){cleanup::start(h)}
}
pub(crate) fn routes()->Router<Hub>{
    Router::new().route("/api/plugins",get(|headers:HeaderMap|async move{
        let local=crate::sessions::local(&headers);
        reply(task(move||catalog::list(local)).await)
    }))
        .merge(webapps::routes()).merge(calls::routes()).merge(cleanup::routes()).merge(drives::routes()).merge(requests::routes()).merge(delta_hub::routes()).layer(DefaultBodyLimit::max(256*1024))
}

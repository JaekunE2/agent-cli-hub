use crate::{Hub,sessions::{self,disk::File}};
use axum::{extract::{State,OriginalUri,Query},http::{HeaderMap,StatusCode as Code},routing::{get,post},Json,Router};
use serde_json::{Value as V,json};
use std::{collections::HashMap,sync::Mutex,path::{Path,PathBuf}};
type Error=(Code,&'static str);
type Result<T>=std::result::Result<T,Error>;
type Reply=(Code,Json<V>);
const BAD:Error=(Code::BAD_REQUEST,"원격 서버 설정을 확인하세요.");
const IO:Error=(Code::SERVICE_UNAVAILABLE,"원격 서버 정보를 확인하지 못했습니다.");
const CHANGED:Error=(Code::CONFLICT,"등록 정보가 변경되었습니다. 새로고침 후 다시 시도하세요.");
const NO:Error=(Code::FORBIDDEN,"허브 PC에서만 사용할 수 있습니다.");
const MISSING:Error=(Code::NOT_FOUND,"등록된 원격 서버를 찾을 수 없습니다.");
static UPDATE:Mutex<()>=Mutex::new(());
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn error((code,msg):Error)->Reply{
    (code,Json(json!({"ok":false,"error":msg,"delivery":"not-sent"})))
}
pub(crate) mod servers;
mod registry;
pub(crate) mod launch;
static HOSTS:tokio::sync::RwLock<()>=tokio::sync::RwLock::const_new(());
mod credentials;
mod ssh;
pub(crate) use ssh::debug_python;
pub mod browse;
mod probe;
mod slurm;
mod api;
mod jobs;
mod access;
pub(crate) use access::{dots,pickle_enabled,pickle_status};
pub(crate) fn gpu_queue(port:u16)->String{
    if port==7777{"gpu-queue.json".into()}else{format!("gpu-queue-{port}.json")}
}
pub(crate) fn observe(h:Hub){jobs::observe(h.clone());access::restore(h)}
#[cfg(test)]mod tests;
pub(crate) fn routes()->Router<Hub>{
    Router::new().merge(access::routes())
        .route("/api/remote-cli/hosts",get(api::list))
        .route("/api/remote-cli/ls",post(browse::list))
        .route("/api/term/remote-reattach",post(launch::reattach))
        .route("/api/gpu/remote",get(api::list))
        .route("/api/remote-cli/probe",post(api::update))
        .route("/api/remote-cli/install",post(api::update))
        .route("/api/gpu/ticket",get(jobs::query))
        .route("/api/gpu/plan",get(jobs::query))
        .route("/api/gpu/request",post(jobs::update))
        .route("/api/gpu/heartbeat",post(jobs::update))
        .route("/api/gpu/release",post(jobs::update))
        .route("/api/gpu/est",post(jobs::update))
        .route("/api/gpu/priority",post(jobs::update))
        .route("/api/gpu/toggle",post(jobs::update))
        .route("/api/gpu/storage",post(jobs::update))
        .route("/api/gpu/execute",post(jobs::update))
        .route("/api/gpu/follow",post(jobs::update))
        .route("/api/gpu/fetch",post(jobs::update))
        .route("/api/gpu/servers",post(api::update))
}

use super::*;
use axum::{body::{Body,to_bytes},extract::Request,response::{Response,IntoResponse},http::Method};
use crate::library::files;
use std::{path::{Path as FsPath,PathBuf},time::Duration,sync::OnceLock};
mod paths;
mod read;
pub(crate) mod transcripts;
mod source;
mod drive;
mod upload;
mod job;
pub(super) use job::start;
const ROOT:&str="data/plugins/call-digest";
const MAX:usize=64*1024*1024;
const LIMIT:Failure=(Code::PAYLOAD_TOO_LARGE,"파일 크기가 한도를 초과했습니다.");
static C:OnceLock<V>=OnceLock::new();

pub(super) fn init(cfg:&V){
    if cfg["callDigest"]["source"].is_object(){let _=C.set(cfg["callDigest"].clone());}
}
fn cfg()->Result<&'static V>{C.get().ok_or(UNKNOWN)}
pub(super) fn enabled()->bool{C.get().is_some()}
fn check(headers:&HeaderMap)->Result<()>{
    cfg()?;
    if !crate::sessions::local(headers){return Err(DENIED)}
    Ok(())
}
fn render(result:Result<V>)->Response{
    use axum::http::{HeaderValue,header::CACHE_CONTROL};
    let mut r=reply(result).into_response();
    r.headers_mut().insert(CACHE_CONTROL,HeaderValue::from_static("no-store"));
    r
}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/calls/days",get(read::days))
        .route("/api/calls/day",get(read::day))
        .route("/api/calls/transcript",get(read::transcript))
        .route("/api/calls/upload",post(upload::write))
        .route("/api/calls/run",post(job::run))
}

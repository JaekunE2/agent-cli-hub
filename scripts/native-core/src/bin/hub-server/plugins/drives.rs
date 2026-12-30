use super::*;
use axum::{body::Body,response::{Response,IntoResponse},http::Method,extract::Request};
use std::{path::PathBuf,sync::OnceLock,time::Duration};
mod config;
mod client;
mod proxy;
pub(super) use proxy::proxy as remote;
mod input;
pub(super) use input::path as leaf;
mod shared;pub(super) use shared::endpoint;
mod transfer;
mod status;
pub(super) use config::{init,state,enabled};

const DOWN:Failure=(Code::BAD_GATEWAY,"드라이브 서버와 연결 상태를 확인하세요.");
const LIMIT:Failure=(Code::PAYLOAD_TOO_LARGE,"드라이브 전송 크기 한도를 초과했습니다.");
const MIB:usize=1024*1024;
static DRIVES:OnceLock<Vec<Drive>>=OnceLock::new();
#[derive(Clone)]
struct Drive{
    id:String,label:String,sub:String,base:String,local:Option<String>,letter:Option<String>,
    unc:Option<String>,start:Option<String>,
}

fn drives()->&'static [Drive]{DRIVES.get().map_or(&[],Vec::as_slice)}
fn by_id(id:&str)->Result<&'static Drive>{
    let key=if id.is_empty(){"gx10"}else{id};
    drives().iter().find(|d|d.id==key).ok_or(UNKNOWN)
}
pub(super) fn routes()->Router<Hub>{
    Router::new()
        .route("/api/drives",get(status::check))
        .route("/api/drive-reconnect",post(status::reconnect))
        .route("/api/drive-fetch",post(transfer::fetch))
        .route("/api/netdrive/{*op}",get(proxy::handle).put(proxy::handle).post(proxy::handle))
}

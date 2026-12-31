use super::*;
use axum::{body::Bytes,http::{Uri,Method},response::{IntoResponse,Response}};
use base64::{engine::general_purpose::STANDARD,Engine};
use std::{process::{Command,Stdio},sync::Arc,time::{Duration,Instant}};
use tokio::{sync::watch,net::TcpListener};
use subtle::ConstantTimeEq;
mod gate;
mod tail;
mod vpn;
mod manage;
mod pickle;
pub(crate) mod dots;
pub(crate) use pickle::{pickle_enabled,pickle_status};
pub(super) fn restore(h:Hub){
    pickle::start(h.clone());
    dots::start(h.clone());
    dots::listen(h.clone());
    manage::restore(h)
}
mod quick;
use gate::{Gate,Mode};
fn now()->u64{crate::usage::millis() as u64}
fn secret()->Result<String>{crate::auth::random().map_err(|_|IO)}
fn eq(a:&str,b:&str)->bool{!a.is_empty()&&bool::from(a.as_bytes().ct_eq(b.as_bytes()))}
fn header<'a>(headers:&'a HeaderMap,name:&str)->&'a str{
    let mut vs=headers.get_all(name).iter();
    let item=vs.next().and_then(|v|v.to_str().ok()).unwrap_or("");
    if vs.next().is_some(){""}else{item}
}
fn local(h:&Hub,headers:&HeaderMap)->bool{
    local_headers(h,headers)&&eq(header(headers,"x-token"),&h.auth.token)
}
fn local_chat(h:&Hub,headers:&HeaderMap)->bool{
    local_headers(h,headers)&&crate::auth::same_origin_session(&h.auth,headers)
}
fn local_headers(h:&Hub,headers:&HeaderMap)->bool{
    h.port==7777&&sessions::local(headers)
        &&!headers.keys().any(|k|k.as_str().starts_with("tailscale-")||k.as_str().starts_with("x-forwarded-")||k=="forwarded")
}
fn enabled()->bool{servers::config().is_ok_and(|v|v["remote"]!="off"&&v["remote"]!=false)}
fn trusted(path:&Path)->bool{
    path.is_absolute()&&crate::history::files::plain(path).is_some_and(|v|v.is_file())
}
pub(super) fn routes()->Router<Hub>{
    Router::new().merge(dots::routes()).merge(pickle::routes()).route("/api/remote",get(manage::info))
        .route("/api/dots/relay/funnel",get(manage::info).post(manage::update))
        .route("/api/remote/settings",get(manage::info).post(manage::update))
        .route("/api/remote/quick",get(quick::info).post(quick::update))
}

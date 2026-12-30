use axum::{Router, middleware, routing::{get,post}};
use std::sync::{Arc,Mutex};
use tokio::sync::broadcast;
#[path="../../gateway_http.rs"] mod gateway_http;
#[path="../../gateway_ws.rs"] mod gateway_ws;
#[path="../../pty_io.rs"] mod pty_io;
mod gateway;
mod pty;
mod state;
mod buffer;
mod requests;
mod launch;
mod approval;
mod events;
mod overview;
mod viewer;
mod answer;
mod vt;
mod read;
mod read_lines;
mod composer;
#[path="../hub-server/term.rs"] mod term;
mod text_view;
mod text_patch;
mod screen;
mod input;
mod guard;
mod folder;
mod control;
mod chat;
mod scheduled;
#[path="../../stream_receipts.rs"] mod stream_receipts;
mod stream;
#[path="../../schedule_term.rs"] mod schedule_term;
mod hibernate;
mod lifecycle;

#[tokio::main(worker_threads=2)]
async fn main() -> std::io::Result<()> {
    let token=std::fs::read_to_string(".token")?;
    let token=token.trim();
    if token.is_empty() || !token.bytes().all(|c| c.is_ascii_graphic()){
        return Err(std::io::ErrorKind::InvalidData.into());
    }
    let port=std::env::var("CCD_PTY_PORT").unwrap_or_else(|_|"7779".into())
        .parse::<u16>().map_err(|_|std::io::ErrorKind::InvalidInput)?;
    let tcp=tokio::net::TcpListener::bind(("127.0.0.1",port)).await?;
    let host=gateway::Host{
        token:token.into(),
        events:broadcast::channel(256).0,
        overview:tokio::sync::watch::channel(()).0,
        state:Arc::new(Mutex::new(state::State::default())),
        started:state::now(),
    };
    let mut app=Router::new().route("/overview-events",get(overview::open))
        .route("/screen",get(read::screen)).route("/viewer",get(viewer::open)).route("/events",get(gateway_ws::upgrade));
    for path in ["/info","/buf"]{
        app=app.route(path,get(gateway_http::request));
    }
    for path in ["/terminal-stream","/chat-input","/app-input","/lifecycle","/schedule-sources","/schedule-input","/spawn","/launch","/write","/resize","/meta","/hibernate","/forget",
                 "/kill","/shutdown","/shutdown-if-idle"]{
        app=app.route(path,post(gateway_http::request));
    }
    let app=app.layer(middleware::from_fn_with_state(host.clone(),gateway_http::auth))
        .with_state(host);
    if port==0 || std::env::var_os("CCD_REPORT_PORT").is_some() {println!("{}",tcp.local_addr()?.port());}
    axum::serve(tcp,app).await
}

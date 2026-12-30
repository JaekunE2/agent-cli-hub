use axum::{
    middleware,
    routing::{get, post},
    Router,
};
use napi::{threadsafe_function::ThreadsafeFunction, Error, Result};
use napi_derive::napi;
use std::{future::IntoFuture, net::TcpListener, sync::Arc};
use tokio::sync::{broadcast, oneshot};

type Callback = ThreadsafeFunction<String, String, String, napi::Status, true, false, 128>;
pub type Channel = broadcast::Sender<(u32, Arc<str>)>;
#[derive(Clone)]
pub struct Host {
    pub token: Arc<str>,
    pub callback: Arc<Callback>,
    pub events: Channel,
}

impl Host {
    pub async fn dispatch(&self, message: String) -> Result<String> {
        self.callback.call_async_catch(Ok(message)).await
    }
}

#[napi]
pub struct Gateway {
    port: u16,
    events: Channel,
    stop: Option<oneshot::Sender<()>>,
}

#[napi]
impl Gateway {
    #[napi(factory)]
    pub fn open(port: u32, token: String, callback: Callback) -> Result<Self> {
        if token.is_empty() || port > 65535 {
            return Err(Error::from_reason("Invalid PTY settings"));
        }
        let tcp = TcpListener::bind(("127.0.0.1", port as u16)).map_err(|e| {
            Error::from_reason(if e.kind() == std::io::ErrorKind::AddrInUse {
                "EADDRINUSE"
            } else {
                "PTY bind failed"
            })
        })?;
        tcp.set_nonblocking(true)?;
        let port = tcp.local_addr()?.port();
        let events = broadcast::channel(256).0;
        let state = Host {
            token: token.into(),
            callback: Arc::new(callback),
            events: events.clone(),
        };
        let (stop, shutdown) = oneshot::channel();
        let rt = tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()?;
        std::thread::Builder::new().spawn(move || {
            rt.block_on(async move {
                let Ok(listener) = tokio::net::TcpListener::from_std(tcp) else {
                    return;
                };
                let mut app = Router::new().route("/events", get(crate::gateway_ws::upgrade));
                for path in ["/info", "/buf"] {
                    app = app.route(path, get(crate::gateway_http::request));
                }
                for path in [
                    "/spawn",
                    "/write",
                    "/resize",
                    "/meta",
                    "/hibernate",
                    "/forget",
                    "/kill",
                    "/shutdown",
                    "/shutdown-if-idle",
                ] {
                    app = app.route(path, post(crate::gateway_http::request));
                }
                let app = app
                    .layer(middleware::from_fn_with_state(
                        state.clone(),
                        crate::gateway_http::auth,
                    ))
                    .with_state(state);
                tokio::select! {
                    _ = axum::serve(listener,app).into_future()=>{},
                    _ = shutdown=>{},
                }
            })
        })?;
        Ok(Self {
            port,
            events,
            stop: Some(stop),
        })
    }
    #[napi(getter)]
    pub fn port(&self) -> u32 {
        self.port.into()
    }
    #[napi]
    pub fn emit(&self, seq: u32, data: String) {
        let _ = self.events.send((seq, data.into()));
    }
    #[napi]
    pub fn close(&mut self) {
        if let Some(s) = self.stop.take() {
            let _ = s.send(());
        }
    }
}

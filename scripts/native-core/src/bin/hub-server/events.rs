use super::Hub;
use axum::{extract::State,response::{IntoResponse,sse::{Sse,Event,KeepAlive}}};
use tokio::sync::broadcast::{self,error::RecvError};
use futures_util::stream;
use std::{convert::Infallible,sync::Arc};
use serde_json::Value;

mod overview;
mod sampling;
mod feeds;
pub(crate) use feeds::gpu_open;
pub fn watch(h:Hub){overview::watch(h.clone());sampling::start(h)}
pub(crate) fn viewing()->bool{CLIENTS.available_permits()<32}
pub(crate) const READY:&str=r#"{"transcript":true}"#;
pub(crate) static CLIENTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(32);

pub type Bus=broadcast::Sender<(&'static str,Arc<String>)>;
pub fn publish(bus:&Bus,name:&'static str,data:&Value){
    if bus.receiver_count()>0{let _=bus.send((name,Arc::new(data.to_string())));}
}
pub async fn open(State(h):State<Hub>)->impl IntoResponse{
    let Ok(client)=CLIENTS.try_acquire()else{return axum::http::StatusCode::SERVICE_UNAVAILABLE.into_response()};
    let state=(h.bus.subscribe(),h.stop.subscribe(),true,client);
    let frames=stream::unfold(state,|(mut rx,mut stop,first,client)|async move{
        if *stop.borrow(){return None}
        let (name,data)=if first{("ready",Arc::new(READY.into()))}else{
            tokio::select!{
                _=stop.changed()=>return None,
                msg=rx.recv()=>match msg{
                    Ok(v) if v.1.len()<=256*1024=>v,
                    Ok(_)=>("ready",Arc::new(READY.into())),
                    Err(RecvError::Lagged(_))=>("ready",Arc::new(READY.into())),
                    Err(RecvError::Closed)=>return None
                }
            }
        };
        let event=Event::default().event(name).data(data.as_str());
        Some((Ok::<_,Infallible>(event),(rx,stop,false,client)))
    });
    ([("cache-control","no-store, no-transform"),("x-accel-buffering","no")],Sse::new(frames).keep_alive(KeepAlive::default())).into_response()
}

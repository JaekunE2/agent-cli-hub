use crate::{Hub,schedule_read};
use axum::{extract::{State,ws::{WebSocketUpgrade,Message}},response::Response,http::StatusCode};
use std::time::Duration;
use tokio::time::timeout;
use serde_json::json;

pub async fn open(State(h):State<Hub>,ws:WebSocketUpgrade)->Result<Response,StatusCode>{
    let mut rx=h.bus.subscribe();
    let mut stop=h.stop.subscribe();
    let mut seq=schedule_read::sequence().await.ok_or(StatusCode::SERVICE_UNAVAILABLE)?;
    Ok(ws.max_message_size(1024).on_upgrade(move|mut socket|async move{
        let ready=json!({"type":"schedules.ready","seq":seq}).to_string();
        let limit=Duration::from_secs(3);
        if !matches!(timeout(limit,socket.send(Message::Text(ready.into()))).await,Ok(Ok(()))){return}
        loop{
            if *stop.borrow(){break}
            tokio::select!{
                _=stop.changed()=>break,
                frame=socket.recv()=>match frame{
                    Some(Ok(Message::Ping(_)|Message::Pong(_)))=>{},
                    _=>break
                },
                next=rx.recv()=>match next{
                    Ok(("schedules.changed",msg))=>{
                        let Some(n)=serde_json::from_str::<serde_json::Value>(&msg).ok()
                            .and_then(|v|v["seq"].as_u64())else{break};
                        if n<=seq{continue}
                        if n!=seq+1||msg.len()>256*1024{break}
                        seq=n;
                        let frame=Message::Text(msg.as_str().into());
                        if !matches!(timeout(limit,socket.send(frame)).await,Ok(Ok(()))){break}
                    }
                    Ok(_)=>{},
                    Err(_)=>break
                }
            }
        }
    }))
}

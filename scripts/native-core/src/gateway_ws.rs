use crate::{
    gateway::Host,
    gateway_http::{failure, Params},
};
use axum::{
    extract::{
        ws::{Message, WebSocketUpgrade},
        Query, State,
    },
    http::StatusCode,
    response::Response,
};

pub async fn upgrade(
    State(host): State<Host>,
    Query(q): Query<Params>,
    ws: WebSocketUpgrade,
) -> Response {
    // Subscribe first. Messages already included in the JS snapshot are skipped below.
    let mut rx = host.events.subscribe();
    let mut initial = String::new();
    let mut watermark = None;
    if q.get("snapshot").is_some_and(|s| s == "1") {
        let Ok(reply) = host.dispatch("/events".to_owned())
            .await
        else {
            return failure(StatusCode::SERVICE_UNAVAILABLE);
        };
        let Some((n, frames)) = reply.split_once('\n') else {
            return failure(StatusCode::INTERNAL_SERVER_ERROR);
        };
        let Ok(seq) = n.parse::<u32>() else {
            return failure(StatusCode::INTERNAL_SERVER_ERROR);
        };
        initial = frames.to_owned();
        watermark = Some(seq);
    }
    ws.max_message_size(65536).max_frame_size(65536).on_upgrade(move |mut socket| async move {
        for line in initial.lines(){
            if socket.send(Message::Text(line.to_owned().into())).await.is_err(){return;}
        }
        drop(initial);
        loop {
            tokio::select! {
                incoming=socket.recv()=>match incoming {
                    Some(Ok(Message::Ping(_)|Message::Pong(_)))=>{},
                    _=>break,
                },
                event=rx.recv()=>{
                    // Disconnect slow consumers on lag so they must resynchronize.
                    let Ok((seq,data))=event else {break};
                    if watermark.is_some_and(|n|seq==n||seq.wrapping_sub(n)>i32::MAX as u32){continue;}
                    watermark=None;
                    if socket.send(Message::Text(data.to_string().into())).await.is_err(){break;}
                }
            }
        }
    })
}

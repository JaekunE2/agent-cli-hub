use super::*;
use axum::{extract::ws::{Message,WebSocketUpgrade,CloseFrame},response::Response};
use tokio::time::{sleep,timeout};

pub async fn open(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>,ws:WebSocketUpgrade)
    -> std::result::Result<Response,Code> {
    local(&headers).map_err(|e|e.0)?;
    let id=q.get("jobId").ok_or(Code::NOT_FOUND)?;
    let call=jobs::find(id).map_err(|e|e.0)?;
    let mut changes=call.job.changed.subscribe();
    let mut shutdown=h.stop.subscribe();
    Ok(ws.max_message_size(1024).on_upgrade(move|mut socket|async move{
        let Ok(_slot)=call.sockets.try_acquire()else{
            let close=Message::Close(Some(CloseFrame{code:1008,reason:"Too many viewers".into()}));
            let _=timeout(Duration::from_secs(1),async {
                if socket.send(close).await.is_ok(){let _=socket.recv().await;}
            }).await;
            return
        };
        let mut cursor=feed::Cursor::default();
        loop{
            if *shutdown.borrow(){break}
            let done=!call.running();
            let value=if done{
                let Ok(row)=call.view()else{break};
                row
            }else{
                let offset=cursor.units;
                let Ok(delta)=cursor.take(&call.job)else{break};
                json!({"offset":offset,"delta":delta})
            };
            let frame=Message::Text(value.to_string().into());
            if !matches!(timeout(Duration::from_secs(3),socket.send(frame)).await,Ok(Ok(()))) || done {break}
            tokio::select!{
                _=shutdown.changed()=>break,
                frame=socket.recv()=>match frame{
                    Some(Ok(Message::Pong(_)|Message::Ping(_)))=>{},
                    Some(Ok(Message::Close(_)))=>{
                        // Reading again flushes the automatic close acknowledgement.
                        drop(_slot);
                        let _=timeout(Duration::from_secs(1),socket.recv()).await;
                        return
                    },
                    _=>break,
                },
                _=sleep(Duration::from_secs(12))=>{},
                _=changes.changed()=>sleep(Duration::from_millis(35)).await,
            }
        }
    }))
}

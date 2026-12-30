use super::*;
pub(in crate::sessions::hooks) async fn open(State(h):State<Hub>,OriginalUri(uri):OriginalUri,
    Query(q):Query<Params>,headers:HeaderMap,ws:WebSocketUpgrade)->std::result::Result<axum::response::Response,Code>{
    if !local(&headers){return Err(Code::FORBIDDEN)}
    let mut feed=watch(&q,uri.path()=="/ws/tool-activity",false).ok_or(Code::BAD_REQUEST)?;
    let mut stop=h.stop.subscribe();
    Ok(ws.max_message_size(1024).on_upgrade(move|mut socket|async move{
        while !*stop.borrow(){
            let data=tokio::select!{
                _=stop.changed()=>return,
                frame=socket.recv()=>match frame{
                    Some(Ok(Message::Ping(_)|Message::Pong(_)))=>continue,
                    _=>return
                },
                msg=feed.next()=>match msg{Some(v)=>v,None=>return}
            };
            let send=socket.send(Message::Text(data.into()));
            if !matches!(timeout(Duration::from_secs(2),send).await,Ok(Ok(()))){return}
        }
    }))
}


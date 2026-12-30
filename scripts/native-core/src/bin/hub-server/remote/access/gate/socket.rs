use super::*;
use axum::extract::ws::{Message,WebSocket,WebSocketUpgrade};

pub(super) async fn upgrade(State(g):State<Arc<Gate>>,uri:Uri,h:HeaderMap,ws:WebSocketUpgrade)->Response{
    let rotate=g.rotate.subscribe();
    if !g.valid(&h,&uri,true)||!g.auth.lock().unwrap().allowed(&h){return Code::FORBIDDEN.into_response()}
    ws.max_message_size(2_097_152).max_frame_size(2_097_152)
        .on_upgrade(move|stream|serve(g,uri,stream,rotate))
}
async fn serve(g:Arc<Gate>,uri:Uri,mut ws:WebSocket,mut rotate:watch::Receiver<()>){
    let mut stop=g.stop.subscribe();
    let mut hub=g.h.stop.subscribe();
    if g.stopped(){return}
    let (tx,mut rx)=tokio::sync::mpsc::channel(128);
    let mut sockets=crate::relay::Sockets::default();
    let m=json!({"type":"ws_open","role":"full","sockId":"1","path":uri.to_string()});
    if sockets.handle(&g.h,m,&tx).is_some(){return}
    loop{
        tokio::select!{
            biased;
            _=stop.changed()=>break,
            _=rotate.changed()=>break,
            _=hub.changed()=>break,
            f=ws.recv()=>match f{
                Some(Ok(Message::Text(s)))=>{
                    let m=json!({"type":"ws_msg","sockId":"1","binary":false,"data":s.as_str()});
                    if sockets.handle(&g.h,m,&tx).is_some(){break}
                }
                Some(Ok(Message::Ping(_)|Message::Pong(_)))=>{},
                _=>break,
            },
            e=rx.recv()=>{
                let Some((_,_,v))=e else{break};
                if v["type"]!="ws_msg"{break}
                let send=ws.send(Message::Text(text(&v["data"]).to_owned().into()));
                if !matches!(tokio::time::timeout(Duration::from_secs(5),send).await,Ok(Ok(()))){break}
            }
        }
    }
}

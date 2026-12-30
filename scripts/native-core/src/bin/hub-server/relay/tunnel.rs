use super::{Hub,Value,timeout,Duration,request,sockets::Sockets};
use tokio_tungstenite::{WebSocketStream,MaybeTlsStream,tungstenite::Message};
use futures_util::{stream::FuturesUnordered,SinkExt,StreamExt};
pub(super) type Socket=WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;

async fn send(ws:&mut Socket,msg:Message)->Option<()>{
    timeout(Duration::from_secs(5),ws.send(msg)).await.ok()?.ok()
}
pub(super) async fn authenticate(ws:&mut Socket,auth:&Value)->Option<()>{
    send(ws,Message::text(auth.to_string())).await?;
    loop{
        match ws.next().await?.ok()?{
            Message::Ping(_)|Message::Pong(_)=>continue,
            Message::Text(t)=>{
                let data:Value=serde_json::from_str(&t).ok()?;
                return (data["type"]=="auth_ok").then_some(())
            }
            _=>return None,
        }
    }
}
const IN_FLIGHT:usize=8;
const READ_SLOTS:usize=IN_FLIGHT-1;
pub async fn run(h:&Hub,mut ws:Socket)->Option<()>{
    let mut pending=FuturesUnordered::new();
    let mut assets=FuturesUnordered::new();
    let mut reads=std::collections::VecDeque::new();
    let mut backlog=std::collections::VecDeque::new();
    let mut pulse=tokio::time::interval(Duration::from_secs(12));
    pulse.tick().await;
    let mut missed=0;
    let mut sockets=Sockets::default();
    let (out,mut events)=tokio::sync::mpsc::channel(8);
    loop{
        // Absorb tab restore bursts without reserving the last slot for reads.
        while pending.len()+assets.len()<READ_SLOTS && (backlog.is_empty()||pending.len()<READ_SLOTS-1){
            let Some(m)=reads.pop_front()else{break};
            pending.push(request::handle(h.clone(),m));
        }
        while assets.len()<READ_SLOTS-1&&pending.len()+assets.len()<READ_SLOTS{
            let Some(m)=backlog.pop_front()else{break};
            assets.push(request::handle(h.clone(),m));
        }
        let out=tokio::select!{
            _=pulse.tick()=>{
                if missed>=2{break}
                missed+=1;
                Message::Ping(Default::default())
            }
            Some(response)=assets.next(),if !assets.is_empty()=>Message::text(response),
            Some(response)=pending.next(),if !pending.is_empty()=>Message::text(response),
            Some(event)=events.recv()=>match sockets.output(event){
                Some(frame)=>Message::text(frame),None=>continue,
            },
            frame=ws.next()=>match frame{
                Some(Ok(Message::Pong(_)))=>{missed=0;continue}
                Some(Ok(Message::Ping(_)))=>continue,
                Some(Ok(Message::Text(t)))=>{
                    let Ok(m)=serde_json::from_str::<Value>(&t) else{continue};
                    let capacity=if m["method"]=="GET"{READ_SLOTS}else{IN_FLIGHT};
                    match m["type"].as_str(){
                        Some("http_req") if request::asset(&m)&&t.len()<=16384&&backlog.len()<256=>{
                            backlog.push_back(m);
                            continue
                        }
                        Some("http_req") if m["method"]=="GET"&&t.len()<=16384&&!request::asset(&m)&&reads.len()<32=>{
                            reads.push_back(m);
                            continue
                        }
                        Some("http_req") if pending.len()+assets.len()<capacity=>{
                            pending.push(request::handle(h.clone(),m));
                            continue
                        }
                        Some("http_req")=>Message::text(request::error(&m,429)),
                        _=>match sockets.handle(h,m,&out){
                            Some(frame)=>Message::text(frame),None=>continue,
                        },
                    }
                }
                _=>break,
            }
        };
        if send(&mut ws,out).await.is_none(){break}
    }
    Some(())
}

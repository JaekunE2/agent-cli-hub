use super::*;
use axum::extract::ws::WebSocket;
use tokio::time::{Duration,Instant,timeout};

async fn send(socket:&mut WebSocket,frames:Vec<Value>)->Option<()>{
    for frame in frames{
        let data=Message::Text(frame.to_string().into());
        timeout(Duration::from_secs(5),socket.send(data)).await.ok()?.ok()?;
    }
    Some(())
}
impl Viewer{
    pub(crate) fn renew(&mut self){
        if self.lease.is_some(){self.lease=Some(Instant::now()+Duration::from_secs(30))}
    }
    pub(super) async fn pump(&mut self,socket:&mut WebSocket,mut rx:tokio::sync::watch::Receiver<()>)->Option<()>{
        let mut initial=true;
        self.visibility();
        loop{
            send(socket,self.output(initial)?).await?;
            initial=false;
            tokio::select!{
                _=tokio::time::sleep_until(self.lease.unwrap_or_else(Instant::now)), if !self.hidden&&self.lease.is_some()=>{
                    self.hidden=true;
                    self.deferred=true;
                    self.visibility();
                }
                update=rx.changed()=>{update.ok()?;}
                incoming=socket.recv()=>match incoming{
                    Some(Ok(Message::Text(data)))=>{
                        let mut failed=false;
                        for part in batch::ready(socket,&data,self.ack.then_some(self.seq)).await?{
                            if part.msg["type"]=="viewer"&&part.msg["visible"]==true{failed=false}
                            let mut frames=self.input(part.msg,part.through,failed).await?;
                            frames.retain(|v|{
                                if v["type"]!="input-error"{return true}
                                !std::mem::replace(&mut failed,true)
                            });
                            send(socket,frames).await?;
                        }
                    }
                    Some(Ok(Message::Pong(_)|Message::Ping(_)))=>{},
                    _=>return None
                }
            }
        }
    }
}

use super::*;
use futures_util::{StreamExt,SinkExt};
use tokio_tungstenite::tungstenite::Message;
use tokio::time::{timeout,Duration};

pub(super) async fn run(h:Hub,id:String,q:HashMap<String,String>,key:Arc<AtomicUsize>,
    mut rx:mpsc::Receiver<String>,out:mpsc::Sender<Event>){
    let mut code=1011;
    if let Ok(mut host)=crate::viewer::connect(&h,&q,true).await{
        loop{
            tokio::select!{
                s=rx.recv()=>{
                    let Some(s)=s else{return};
                    key.fetch_sub(s.len(),Ordering::Relaxed);
                    if !matches!(timeout(Duration::from_secs(5),host.send(Message::text(s))).await,Ok(Ok(()))){break}
                }
                frame=host.next()=>match frame{
                    Some(Ok(Message::Text(s)))=>{
                        let msg=json!({"type":"ws_msg","sockId":id,"binary":false,"data":s.as_str()});
                        if out.send((id.clone(),key.clone(),msg)).await.is_err(){return}
                    }
                    Some(Ok(Message::Close(Some(c))))=>{code=c.code.into();break}
                    Some(Ok(Message::Ping(_)|Message::Pong(_)))=>{}
                    _=>break,
                }
            }
        }
    }
    let msg=close(&id,code);
    let _=out.send((id,key,msg)).await;
}

use super::*;
use tokio::{sync::broadcast,time::{interval,Duration}};

pub(super) async fn run(mut rx:broadcast::Receiver<(&'static str,Arc<String>)>,
    id:String,key:Arc<AtomicUsize>,out:mpsc::Sender<Event>,_client:tokio::sync::SemaphorePermit<'static>){
    let mut pulse=interval(Duration::from_secs(12));
    pulse.tick().await;
    let ready=||format!("event: ready\ndata: {}\n\n",crate::events::READY);
    let mut data=ready();
    loop{
        let msg=json!({"type":"ws_msg","sockId":id,"binary":false,"data":data});
        if out.send((id.clone(),key.clone(),msg)).await.is_err(){return}
        data=loop{
            tokio::select!{
                _=pulse.tick()=>break ": ping\n\n".into(),
                event=rx.recv()=>match event{
                    Ok((kind @ ("overview"|"recent"|"transcript"|"gpu"|"term-seen"|"attention-seen"),body)) if body.len()<=256*1024=>{
                        break format!("event: {kind}\ndata: {body}\n\n")
                    }
                    Ok(("term-seen"|"attention-seen",_))|Err(broadcast::error::RecvError::Lagged(_))=>{
                        break ready()
                    }
                    Ok(("git",_))=>break "event: git\ndata: {}\n\n".into(),
                    Ok(_)=>continue,
                    Err(broadcast::error::RecvError::Closed)=>return,
                }
            }
        };
    }
}

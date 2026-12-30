use super::*;
use std::sync::{Mutex,OnceLock};
use tokio::sync::mpsc;
static FILE:Mutex<Option<String>>=Mutex::new(None);
static TX:OnceLock<mpsc::Sender<(String,Event)>>=OnceLock::new();

pub(in crate::relay::board::activity) fn select(path:Option<String>){
    if let Ok(mut active)=FILE.lock(){*active=path.clone()}
    crate::attention::select_board(path);
}
pub(super) fn submit(e:Event){
    let Some(tx)=TX.get()else{return};
    let Ok(guard)=FILE.lock()else{return};
    let Some(file)=guard.as_ref()else{return};
    if tx.try_send((file.clone(),e)).is_err(){eprintln!("CHBook activity queue unavailable")}
}
pub(in crate::relay::board::activity) async fn projects(h:&Hub)->Result<(),Fail>{
    let Some(path)=FILE.lock().map_err(|_|io())?.clone()else{return Ok(())};
    let batch=tokio::task::spawn_blocking(||super::projects::scan(true)).await.map_err(|_|io())?;
    if batch.is_empty(){return Ok(())}
    record(path,batch,h).await
}
async fn record(path:String,batch:Vec<Event>,h:&Hub)->Result<(),Fail>{
    let _guard=WRITE.lock().await;
    let (file,mut data)=state::load_file(path).await?;
    let mut changed=false;
    for e in batch{changed|=record::event(&mut data,e)?}
    if changed{
        let _=state::save(file,data).await?;
        crate::events::publish(&h.bus,"chbook",&json!({}));
        crate::events::publish(&h.bus,"overview",&json!({}));
    }
    Ok(())
}
pub(in crate::relay::board::activity) fn start(h:Hub){
    let (tx,mut rx)=mpsc::channel(256);
    if TX.set(tx).is_err(){return}
    tokio::spawn(async move{
        let mut stop=h.stop.subscribe();
        let mut batch=Vec::with_capacity(32);
        loop{
            tokio::select!{
                _=stop.changed()=>{rx.close();}
                n=rx.recv_many(&mut batch,32)=>if n==0{break}
            }
            let mut groups=std::collections::HashMap::<String,Vec<Event>>::new();
            for (path,e) in batch.drain(..){groups.entry(path).or_default().push(e)}
            for (path,events) in groups{
                if record(path,events,&h).await.is_err(){eprintln!("CHBook activity could not be saved")}
            }
        }
    });
}

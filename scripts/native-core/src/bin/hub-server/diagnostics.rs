use serde_json::{json,Value};
use std::sync::{Mutex,LazyLock,OnceLock};
use tokio::sync::mpsc;
mod file;
mod mail;
mod groups;
pub mod report;
#[cfg(test)]mod tests;

static STATE:LazyLock<Mutex<groups::Groups>>=LazyLock::new(Default::default);
static LOG:OnceLock<mpsc::Sender<Value>>=OnceLock::new();

// Call sites supply a fixed subsystem and code. Never log request data or an exception payload.
pub(crate) fn report(tag:&'static str,code:&'static str){
    if let Ok(mut state)=STATE.lock(){
        for item in state.add(tag,code,crate::usage::millis()){
            if let Some(tx)=LOG.get(){let _=tx.try_send(item);}
        }
    }
}
pub(crate) fn latest()->Value{
    STATE.lock().map_or(Value::Null,|s|s.last.clone())
}
fn flush(all:bool)->Vec<Value>{
    STATE.lock().map(|mut s|s.flush(crate::usage::millis(),all)).unwrap_or_default()
}
async fn write(rows:Vec<Value>){
    if !rows.is_empty(){
        let _=tokio::task::spawn_blocking(move||file::append(std::path::Path::new("server.log"),&rows)).await;
    }
}
pub(crate) fn start(h:&crate::Hub)->tokio::task::JoinHandle<()>{
    let (tx,mut rx)=mpsc::channel(128);
    let _=LOG.set(tx);
    let mut stop=h.stop.subscribe();
    let local=h.port==7777;
    std::panic::set_hook(Box::new(|_|{
        if let Ok(mut state)=STATE.try_lock(){
            for item in state.add("uncaughtException","PANIC",crate::usage::millis()){
                if let Some(tx)=LOG.get(){let _=tx.try_send(item);}
            }
        }
        eprintln!("Hub runtime error");
    }));
    tokio::spawn(async move{
        let mut timer=tokio::time::interval(std::time::Duration::from_secs(60));
        let mut next=0;
        let mut batch=Vec::with_capacity(32);
        loop{
            tokio::select!{
                _=stop.changed()=>break,
                _=timer.tick()=>write(flush(false)).await,
                n=rx.recv_many(&mut batch,32)=>{
                    if n==0{break}
                    if local{
                        if let Some(first)=batch.iter().find(|v|v["count"]==1){mail::attempt(first,&mut next);}
                    }
                    write(std::mem::take(&mut batch)).await;
                }
            }
        }
        rx.close();
        while let Ok(v)=rx.try_recv(){batch.push(v)}
        batch.extend(flush(true));
        write(batch).await
    })
}

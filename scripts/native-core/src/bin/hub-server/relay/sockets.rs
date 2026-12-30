use super::{Hub,Value,json};
use axum::{http::Uri,extract::Query};
use std::{collections::HashMap,sync::{Arc,atomic::{AtomicUsize,Ordering}}};
use tokio::sync::mpsc;
mod pipe;
mod events;
mod hooks;

struct Entry{
    task:tokio::task::JoinHandle<()>,tx:Option<mpsc::Sender<String>>,bytes:Arc<AtomicUsize>,
}
impl Drop for Entry{fn drop(&mut self){self.task.abort()}}
type Event=(String,Arc<AtomicUsize>,Value);
#[derive(Default)]
pub struct Sockets(HashMap<String,Entry>);
fn close(id:&str,code:u16)->Value{json!({"type":"ws_close","sockId":id,"code":code})}

impl Sockets{
    pub fn output(&mut self,(id,key,m):Event)->Option<String>{
        if !Arc::ptr_eq(&self.0.get(&id)?.bytes,&key){return None}
        if m["type"]=="ws_close"{self.0.remove(&id);}
        Some(m.to_string())
    }
    pub fn handle(&mut self,h:&Hub,m:Value,out:&mpsc::Sender<Event>)->Option<String>{
        let id=m["sockId"].as_str().filter(|s|!s.is_empty()&&s.len()<=256)?;
        let fail=|code|Some(close(id,code).to_string());
        match m["type"].as_str()?{
            "ws_open"=>{
                self.0.remove(id);
                if self.0.len()>=24{return fail(1013)}
                let bytes=Arc::new(AtomicUsize::new(0));
                let (task,tx)=if m["path"].as_str().is_some_and(|s|s.len()<=8192&&s.split('?').next()==Some("/ws/events")){
                    let Ok(client)=crate::events::CLIENTS.try_acquire()else{return fail(1013)};
                    (tokio::spawn(events::run(h.bus.subscribe(),id.into(),bytes.clone(),out.clone(),client)),None)
                }else if m["path"].as_str().is_some_and(|s|matches!(s.split('?').next(),Some("/ws/hooks"|"/ws/tool-activity"))){
                    let Some(feed)=hooks::connect(&m)else{return fail(1008)};
                    (tokio::spawn(hooks::run(feed,id.into(),bytes.clone(),out.clone())),None)
                }else{
                    let Some(mut q)=query(&m) else{return fail(1008)};
                    if m["role"]!="full"{q.insert("preview".into(),"1".into());}
                    let (tx,rx)=mpsc::channel(128);
                    (tokio::spawn(pipe::run(h.clone(),id.into(),q,bytes.clone(),rx,out.clone())),Some(tx))
                };
                self.0.insert(id.into(),Entry{task,tx,bytes});
            }
            "ws_msg"=>{
                let entry=self.0.get(id)?;
                let Some(tx)=&entry.tx else{
                    self.0.remove(id);
                    return fail(1008)
                };
                if let Some(s)=m["data"].as_str().filter(|_|m["binary"]!=true){
                    if entry.bytes.fetch_add(s.len(),Ordering::Relaxed)+s.len()<=2097152
                        && tx.try_send(s.into()).is_ok(){return None}
                }
                self.0.remove(id);
                return fail(1013)
            }
            "ws_close"=>{self.0.remove(id);}
            _=>{}
        }
        None
    }
}
fn query(m:&Value)->Option<HashMap<String,String>>{
    let path=m["path"].as_str()?;
    if path.len()>8192||!path.starts_with("/ws/term?")||path.contains('#'){return None}
    let uri=path.parse::<Uri>().ok()?;
    let Query(q)=Query::try_from_uri(&uri).ok()?;
    Some(q)
}

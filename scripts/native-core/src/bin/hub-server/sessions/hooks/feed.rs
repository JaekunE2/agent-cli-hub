use super::*;
use std::sync::LazyLock;
use tokio::{sync::broadcast::{self,Sender,Receiver},time::{timeout,Duration}};
use axum::extract::ws::{WebSocketUpgrade,Message};
static EVENTS:LazyLock<Sender<Arc<V>>>=LazyLock::new(||broadcast::channel(128).0);
#[cfg(windows)]mod pipe;
#[cfg(windows)]pub(crate) use pipe::start;
#[cfg(windows)]pub(super) use pipe::signal;

pub(crate) struct Feed{
    bus:Receiver<Arc<V>>,tid:String,sid:String,start:Option<u64>,details:bool,remote:bool
}
pub(crate) fn watch(q:&Params,details:bool,remote:bool)->Option<Feed>{
    let mut tid=q.get("termId").cloned().unwrap_or_default();
    let mut sid=q.get("sessionId").cloned().unwrap_or_default();
    if let Some(k)=sid.strip_prefix("term:"){
        if k.is_empty()||!tid.is_empty()&&tid!=k{return None}
        tid=k.into();
        sid.clear()
    }
    if !tid.is_empty()&&!entry::key(&tid)||!sid.is_empty()&&!entry::key(&sid){return None}
    let start=match q.get("expectedStartedAt"){Some(v)=>Some(v.parse().ok()?),None=>None};
    Some(Feed{bus:EVENTS.subscribe(),tid,sid,start,details,remote})
}
pub(super) fn publish(e:V,start:&V){
    if EVENTS.receiver_count()==0{return}
    let mut event=json!({"type":"hook-event","termId":e["termId"],"sessionId":e["sessionId"],"startedAt":start});
    event["event"]=e;
    let _=EVENTS.send(Arc::new(event));
}
mod socket;
pub(super) use socket::open;

impl Feed{
    pub(crate) async fn next(&mut self)->Option<String>{
        loop{
            let v=self.bus.recv().await.ok()?;
            if !self.tid.is_empty()&&v["termId"]!=self.tid||!self.sid.is_empty()&&v["sessionId"]!=self.sid||
                self.start.is_some_and(|n|v["startedAt"]!=n){continue}
            let mut msg=(*v).clone();
            if !self.details{msg.as_object_mut()?.remove("event");}
            else if self.remote{
                let data=msg["event"].as_object_mut()?;
                data.retain(|k,_|matches!(k.as_str(),"ts"|"tool"|"status"));
            }
            return Some(msg.to_string())
        }
    }
}


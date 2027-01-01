use crate::gateway::Host;
use axum::{extract::{Query,State,ws::{WebSocketUpgrade,Message,CloseFrame}},response::Response};
use serde_json::Value;
use std::collections::HashMap;
mod batch;
mod pump;

pub struct Viewer{
    pub host:Host,pub id:String,pub generation:u64,
    pub lease:Option<tokio::time::Instant>,
    pub visible:Option<tokio::sync::watch::Receiver<()>>,
    pub hidden:bool,pub preview:bool,pub ack:bool,pub seq:u64,
    pub resume:Option<String>,pub offset:u64,pub size:(u16,u16),pub deferred:bool,pub exited:bool,
}
pub async fn open(State(host):State<Host>,Query(q):Query<HashMap<String,String>>,ws:WebSocketUpgrade)->Response{
    ws.max_message_size(2_000_000).on_upgrade(move |mut socket|async move{
        let id=q.get("id").cloned().unwrap_or_default();
        let start=q.get("start");
        let binding=host.state.lock().ok().and_then(|s|{
            let t=s.terms.get(&id)?;
            if start.is_some_and(|n|n!=&t.started.to_string()){return None}
            if q.get("pid").is_some_and(|v|v!=&t.pid.to_string()){return None}
            Some((t.generation,t.changed.subscribe()))
        });
        let changed=Message::Close(Some(CloseFrame{code:4009,reason:"Terminal changed".into()}));
        let Some((generation,rx))=binding else{let _=socket.send(changed).await;return};
        let flag=|k:&str|q.get(k).is_some_and(|v|v=="1");
        let lease=(flag("heartbeat")&&!flag("preview")).then(tokio::time::Instant::now);
        let mut view=Viewer{host,id,generation,lease,visible:None,hidden:flag("hidden"),preview:flag("preview"),
            ack:start.is_some()&&!flag("preview"),seq:0,
            resume:q.get("cursor").filter(|v|start.is_some()&&!flag("preview")&&v.len()<=100).cloned(),offset:0,size:(0,0),deferred:false,exited:false};
        if flag("answer")||flag("preview")&&flag("text"){
            if flag("answer")&&start.is_none(){return}
            return view.text(socket,rx,flag("answer"),flag("delta")).await;
        }
        view.renew();
        view.pump(&mut socket,rx).await;
        let _=socket.send(changed).await;
    })
}

use std::sync::{Arc,Mutex};
use tokio::sync::broadcast;
use crate::state::State;
use serde_json::{json,Value};

#[derive(Clone)]
pub struct Host{
    pub token:Arc<str>,
    pub overview:tokio::sync::watch::Sender<()>,
    pub events:broadcast::Sender<(u32,Arc<str>)>,
    pub state:Arc<Mutex<State>>,
    pub started:u64,
}
impl Host{
    pub fn emit(&self,s:&mut State,event:Value){
        s.seq=s.seq.wrapping_add(1);
        self.overview.send_replace(());
        if self.events.receiver_count()>0{
            let _=self.events.send((s.seq,event.to_string().into()));
        }
    }
    pub async fn dispatch(&self,message:String)->Result<String,()>{
        let host=self.clone();
        tokio::task::spawn_blocking(move ||{
            if let Some(raw)=message.strip_prefix("/lifecycle\n"){
                let (status,body)=host.lifecycle(serde_json::from_str(raw).map_err(|_|())?);
                return Ok(format!("{status}\n{body}"))
            }
            if let Some(raw)=message.strip_prefix("/schedule-input\n"){
                let b=serde_json::from_str(raw).map_err(|_|())?;
                let (status,body)=host.scheduled(&b);
                return Ok(format!("{status}\n{body}"))
            }
            if let Some(raw)=message.strip_prefix("/chat-input\n"){
                let b:Value=serde_json::from_str(raw).map_err(|_|())?;
                let (status,body)=host.chat(b);
                return Ok(format!("{status}\n{body}"))
            }
            if let Some(raw)=message.strip_prefix("/app-input\n"){
                let b:Value=serde_json::from_str(raw).map_err(|_|())?;
                if !b["expectedApp"].is_object(){return Err(())}
                let (status,body)=host.stream(b,true);
                return Ok(format!("{status}\n{body}"))
            }
            if let Some(raw)=message.strip_prefix("/terminal-stream\n"){
                let mut v:Value=serde_json::from_str(raw).map_err(|_|())?;
                let write=v["write"].as_bool().ok_or(())?;
                let (status,body)=host.stream(v["body"].take(),write);
                return Ok(format!("{status}\n{body}"))
            }
            if message=="/events"{
                let s=host.state.lock().map_err(|_|())?;
                let mut frames=vec![s.seq.to_string()];
                for term in s.terms.values(){
                    frames.push(json!({"type":"snapshot","term":term.info(),
                        "buf":term.buf.last(400_000)}).to_string());
                }
                frames.push(json!({"type":"snapshot-ready"}).to_string());
                return Ok(frames.join("\n"))
            }
            let (path,raw)=message.split_once('\n').ok_or(())?;
            let (status,body)=match serde_json::from_str::<Value>(raw){
                Ok(v) if v.is_object()=>{
                    if path=="/info"&&v["display"]==true{
                        crate::approval::refresh(&host,None);
                        crate::read::idle::trim(&host);
                    }
                    let mut s=host.state.lock().map_err(|_|())?;
                    host.handle(&mut s,path,v)
                },
                _=>(400,json!({"error":"Invalid request"}))
            };
            Ok(format!("{status}\n{body}"))
        }).await.map_err(|_|())?
    }
}

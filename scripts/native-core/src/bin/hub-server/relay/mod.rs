use crate::Hub;
use serde_json::{json,Value};
use std::{sync::{Arc,Mutex,atomic::{AtomicBool,Ordering}},time::Duration};
use tokio::time::{sleep,timeout};
use tokio_tungstenite::{connect_async_with_config,tungstenite::protocol::WebSocketConfig};
mod tunnel;
mod sockets;
mod request;
mod dashboard;

pub(super) fn redact(row:&mut Value){term(row,false)}
pub(super) fn term(row:&mut Value,full:bool){
    let root=full.then(||crate::git_review::code_alias(row)).flatten();
    crate::history::model::for_relay(row);
    if let Some(fields)=row.as_object_mut(){
        fields.remove("codeRoot");
        if let Some(label)=root{fields.insert("codeRoot".into(),json!(label));}
        fields.remove("cwd");
        fields.remove("pid");
        fields.remove("account");
        fields.remove("accountId");
        fields.remove("modelObserved");
        fields.remove("effortObserved");
        if let Some(mut card)=fields.remove("projectTask"){
            if full&&card.is_object(){
                card.as_object_mut().unwrap().retain(|k,v|match k.as_str(){
                    "projectId"|"taskId"=>v.is_string(),"readOnly"=>v.is_boolean(),_=>false
                });
                fields.insert("projectTask".into(),card);
            }
        }
        if let Some(block)=fields.get_mut("startupBlock"){
            if block.as_str().is_some_and(|s|!s.is_empty()){*block=json!("blocked")}
        }
    }
}
pub(crate) mod config;
pub(crate) mod board;
mod manage;
mod remote;
pub(crate) use remote::{client as http_client,replies::reply_access,device_id};
mod qr;
pub(crate) use request::handle as proxy_request;
pub(crate) use sockets::Sockets;
pub(crate) use qr::image as qr_image;
use config::Config;
pub use manage::{status,toggle,pair,revoke,diagnostics};

#[derive(Default)]
pub struct Control{
    current:Mutex<Option<Running>>,
    gate:tokio::sync::Mutex<()>,
    recent:Mutex<std::collections::VecDeque<Value>>,
}
struct Running{
    cfg:Arc<Config>,online:Arc<AtomicBool>,task:Option<tokio::task::JoinHandle<()>>,
}
impl Control{
    pub(super) fn connection(&self,route:Option<&str>)->(Option<bool>,Option<bool>){
        let current=self.snapshot();
        let online=current.as_ref().map(|(cfg,v)|cfg.enabled&&v.load(Ordering::Acquire));
        let external=route.filter(|v|!v.is_empty()).map(|url|{
            current.is_some_and(|(cfg,_)|cfg.enabled&&remote::summary(&cfg)["fixedUrl"]==url)
        });
        (online,external)
    }
    // A fixed address still requires a paired device. Never issue a pairing code here.
    pub(crate) fn phone_link(&self)->Option<Value>{
        let (cfg,online)=self.snapshot()?;
        if !cfg.enabled||!online.load(Ordering::Acquire)||!cfg.base.starts_with("https://"){return None}
        let mut info=remote::summary(&cfg);
        let qr=qr_image(info["fixedUrl"].as_str()?)?;
        info["qr"]=json!(qr);
        info["connected"]=json!(true);
        Some(info)
    }
    fn snapshot(&self)->Option<(Arc<Config>,Arc<AtomicBool>)>{
        self.current.lock().ok()?.as_ref().map(|r|(r.cfg.clone(),r.online.clone()))
    }
}
async fn connect(c:&Config)->Option<tunnel::Socket>{
    let body=json!({"hubId":c.id,"secret":c.secret});
    let res=remote::client()?.post(format!("{}/api/relay/register",c.base)).json(&body).send().await.ok()?;
    if !res.status().is_success(){return None}
    let url=format!("ws{}/hub-relay/tunnel",&c.base[4..]);
    let opts=WebSocketConfig::default().max_message_size(Some(3000000)).max_frame_size(Some(3000000));
    let (mut ws,_)=timeout(Duration::from_secs(12),connect_async_with_config(url,Some(opts),true)).await.ok()?.ok()?;
    let auth=json!({"type":"auth","hubId":c.id,"secret":c.secret});
    timeout(Duration::from_secs(15),tunnel::authenticate(&mut ws,&auth)).await.ok()??;
    Some(ws)
}
pub fn start(h:Hub){
    if let Some(c)=Config::load(){install(&h,c,None)}
}
fn install(h:&Hub,c:Config,mut first:Option<tunnel::Socket>){
    let mut current=h.relay.current.lock().unwrap();
    crate::push::revoke_replies(None);
    if let Some(task)=current.take().and_then(|r|r.task){task.abort()}
    let cfg=Arc::new(c);
    let online=Arc::new(AtomicBool::new(first.is_some()));
    let task=cfg.enabled.then(||{
        let h=h.clone();
        let mut stop=h.stop.subscribe();
        let (c,online)=(cfg.clone(),online.clone());
        tokio::spawn(async move{
            let mut delay=1500;
            loop{
                let socket=match first.take(){
                    Some(ws)=>Some(ws),
                    None=>tokio::select!{_=stop.changed()=>return,r=connect(&c)=>r},
                };
                if let Some(ws)=socket{
                    online.store(true,Ordering::Release);
                    tokio::select!{_=stop.changed()=>return,_=tunnel::run(&h,ws)=>{}}
                    online.store(false,Ordering::Release);
                    delay=1500;
                }
                tokio::select!{_=stop.changed()=>return,_=sleep(Duration::from_millis(delay))=>{}}
                delay=(delay*2).min(15000);
            }
        })
    });
    *current=Some(Running{cfg,online,task});
}

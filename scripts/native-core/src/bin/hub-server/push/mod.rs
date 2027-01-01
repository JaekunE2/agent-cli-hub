use crate::Hub;
use serde_json::{Value as V,json};
use std::{collections::HashMap,sync::{Mutex,OnceLock},time::{Duration,Instant}};
use axum::{Json,http::{HeaderMap,StatusCode as Code},body::Bytes};
mod store;
mod wire;
mod dispatch;
mod api;
mod replies;
pub(crate) use replies::revoke_replies;
mod observe;
mod chat;
pub(crate) use chat::chat;
#[cfg(test)] mod tests;
pub(crate) use api::{get,post,remote,gate};
pub(crate) type Reply=(Code,Json<V>);
fn error(code:Code,name:&str)->Reply{(code,Json(json!({"error":name})))}
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn ok(body:V)->Reply{(Code::OK,Json(body))}

struct Service{
    signer:wire::Identity,
    data:Mutex<store::Saved>,
    tests:Mutex<HashMap<String,Instant>>,
    pending:Mutex<HashMap<String,u64>>,
    wake:tokio::sync::Notify,
    requests:tokio::sync::Semaphore
}
static INSTANCE:OnceLock<Service>=OnceLock::new();
impl Service{
    fn open(path:std::path::PathBuf)->Option<Self>{
        let (data,signer)=store::Saved::load(path)?;
        Some(Self{data:Mutex::new(data),signer,tests:Mutex::default(),pending:Mutex::default(),
            wake:tokio::sync::Notify::new(),requests:tokio::sync::Semaphore::new(4)})
    }
    #[cfg(test)]
    fn devices(&self)->Vec<V>{
        self.data.lock().map(|s|s.devices.clone()).unwrap_or_default()
    }
    fn contains(&self,sub:&V)->bool{
        self.data.lock().is_ok_and(|s|s.devices.contains(sub))
    }
}
pub(crate) fn ready()->bool{INSTANCE.get().is_some()}
pub(crate) fn start(h:&Hub){
    if h.port!=7777||!crate::web::mobile::enabled(){return}
    let Some(s)=Service::open("data/plugins/mobile-web/push.json".into())else{return};
    if INSTANCE.set(s).is_ok(){
        if let Some(service)=INSTANCE.get(){observe::start(h.clone(),service)}
    }
}

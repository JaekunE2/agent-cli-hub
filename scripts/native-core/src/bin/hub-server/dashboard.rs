use super::{Hub,usage::Usage};
use axum::{extract::{Query,State},Json,http::StatusCode};
use serde_json::{json,Value as V};
use std::{sync::Arc,env,fs,collections::HashMap,time::{Duration,Instant}};
use tokio::sync::Mutex;
mod launch;
pub(crate) fn watch(h:Hub){
    let svc=&h.dashboard;
    if !svc.auto||!svc.usage.local||svc.entry.is_none(){return}
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        while !*stop.borrow(){
            let before=h.dashboard.usage.status();
            let state=h.dashboard.usage.health(false).await;
            if state["state"]=="offline"{
                if let Some(_guard)=crate::activity::begin(&h,"사용량 서비스 복구"){
                    h.dashboard.start(true).await;
                }
            }
            if h.dashboard.usage.status()["state"]!=before["state"]{
                crate::events::publish(&h.bus,"overview",&json!({}));
            }
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(60))=>{}
            }
        }
    });
}
pub(crate) mod home;
pub(crate) mod system_extra;
pub(crate) mod system_ops;
pub(crate) mod local_proxy;
pub async fn accounts(State(h):State<Hub>,req:axum::extract::Request)->(StatusCode,Json<V>){
    let body=if req.method()==axum::http::Method::POST{
        let data=axum::body::to_bytes(req.into_body(),65536).await;
        let Some(v)=data.ok().and_then(|b|serde_json::from_slice::<V>(&b).ok()) else{
            return (StatusCode::BAD_REQUEST,Json(json!({"error":"invalid account request"})))
        };
        Some(v)
    }else{None};
    let (code,data)=h.dashboard.usage.accounts(body).await;
    (StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_GATEWAY),Json(data))
}

pub struct Service{
    usage:Usage,
    pub(crate) agy:bool,
    pub(crate) switch_cross_agent:bool,
    auto:bool,
    pending:Mutex<Option<Instant>>,
    entry:Option<std::path::PathBuf>
}
impl Service{
    #[cfg(test)]
    pub(crate) fn synthetic()->Arc<Self>{
        Arc::new(Self{usage:Usage::new("http://127.0.0.1:1").unwrap(),auto:false,agy:false,
            switch_cross_agent:false,pending:Mutex::new(None),entry:None})
    }
    pub fn new(port:u16)->Result<Arc<Self>,String>{
        let cfg:V=fs::read_to_string("config.json").ok().and_then(|s|serde_json::from_str(s.trim_start_matches('\u{feff}')).ok()).unwrap_or_default();
        crate::web::mobile::init(&cfg);
        let url=env::var("CCD_USAGE_URL").ok().filter(|s|!s.is_empty())
            .or_else(||cfg["usageUrl"].as_str().filter(|s|!s.is_empty()).map(String::from))
            .unwrap_or_else(||"http://127.0.0.1:4777".into());
        let usage=Usage::new(&url)?;
        let auto=crate::instance::enabled(port,"CCD_USAGE_RESTART");
        let entry=launch::entry(&cfg);
        Ok(Arc::new(Self{usage,auto,agy:cfg["antigravity"]==true,
            switch_cross_agent:cfg["switchCrossAgentAuto"]==true,pending:Mutex::new(None),entry}))
    }
    pub fn overview(self:&Arc<Self>)->V{
        let mut status=self.usage.status();
        status["url"]=json!(self.usage.base);
        status["hasLocalServer"]=json!(self.usage.local&&self.entry.is_some());
        let service=self.clone();
        tokio::spawn(async move{
            if service.usage.health(false).await["state"]=="offline"{service.recover()}
        });
        status
    }
    fn recover(self:&Arc<Self>){
        if !self.auto||!self.usage.local||self.entry.is_none(){return}
        let service=self.clone();
        tokio::spawn(async move{service.start(true).await;});
    }
}
pub async fn usage(State(h):State<Hub>,Query(q):Query<HashMap<String,String>>)->Json<V>{
    let mut v=h.dashboard.usage.report(q.contains_key("force")).await;
    if v["refused"]==true{h.dashboard.recover()}
    crate::projects::options::observe_usage(&v["data"]);
    Json(v["data"].take())
}
pub async fn start(State(h):State<Hub>)->(StatusCode,Json<V>){
    let v=h.dashboard.start(false).await;
    (if v["ok"]==true{StatusCode::OK}else{StatusCode::BAD_GATEWAY},Json(v))
}

pub(crate) async fn relay(h:Hub)->Json<V>{
    let mut data=h.dashboard.usage.report(false).await["data"].take();
    crate::projects::options::observe_usage(&data);
    if let Some(list)=data["accounts"].as_array_mut(){
        for card in list{
            if let Some(fields)=card.as_object_mut(){
                fields.retain(|k,_|matches!(k.as_str(),"provider"|"ok"|"live"|"plan"|"meters"|"fetchedAt"));
                for m in fields.get_mut("meters").and_then(V::as_array_mut).into_iter().flatten(){
                    if let Some(f)=m.as_object_mut(){f.retain(|k,_|matches!(k.as_str(),"name"|"usedPercent"|"resetsAt"));}
                }
            }
        }
    }
    Json(data)
}

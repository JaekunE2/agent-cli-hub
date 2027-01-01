use super::{Hub,usage::Usage};
use axum::{extract::{Query,State},Json,http::StatusCode};
use serde_json::{json,Value as V};
use std::{sync::Arc,env,fs,collections::HashMap,time::{Duration,Instant}};
use tokio::sync::Mutex;
mod launch;
mod relay;
pub(crate) use home::google_logins;
pub(crate) use relay::plan as account_plan;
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
    if !crate::sessions::local(req.headers()){return denied()}
    let body=if req.method()==axum::http::Method::POST{
        let data=axum::body::to_bytes(req.into_body(),65536).await;
        let Some(v)=data.ok().and_then(|b|serde_json::from_slice::<V>(&b).ok()) else{
            return (StatusCode::BAD_REQUEST,Json(json!({"error":"invalid account request"})))
        };
        Some(v)
    }else{None};
    h.dashboard.ready().await;
    let (code,data)=h.dashboard.usage.accounts(body).await;
    (StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_GATEWAY),Json(data))
}

// Reuse the dashboard cache. Choosing an account must still work when usage is offline.
pub(crate) async fn warm_accounts(h:&crate::Hub){
    if !h.dashboard.usage.local{return}
    if let Ok(result)=tokio::time::timeout(std::time::Duration::from_millis(450),h.dashboard.usage.report(false)).await{
        if result["data"]["available"]==true{crate::projects::options::observe_usage(&result["data"])}
    }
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
    // Let the first page load wait for the same local start as the background watcher.
    // Never replay a registration or deletion.
    async fn ready(&self){
        if self.auto&&self.usage.local&&self.entry.is_some()&&self.usage.health(false).await["state"]=="offline"{
            self.start(true).await;
        }
    }
    fn recover(self:&Arc<Self>){
        if !self.auto||!self.usage.local||self.entry.is_none(){return}
        let service=self.clone();
        tokio::spawn(async move{service.start(true).await;});
    }
}
fn denied()->(StatusCode,Json<V>){
    (StatusCode::FORBIDDEN,Json(json!({"error":"로컬 허브에서만 사용할 수 있습니다."})))
}
pub async fn usage(State(h):State<Hub>,headers:axum::http::HeaderMap,Query(q):Query<HashMap<String,String>>)->(StatusCode,Json<V>){
    if !crate::sessions::local(&headers){return denied()}
    h.dashboard.ready().await;
    let mut v=h.dashboard.usage.report(q.contains_key("force")).await;
    if v["refused"]==true{h.dashboard.recover()}
    crate::projects::options::observe_usage(&v["data"]);
    (StatusCode::OK,Json(v["data"].take()))
}
pub async fn start(State(h):State<Hub>)->(StatusCode,Json<V>){
    let v=h.dashboard.start(false).await;
    (if v["ok"]==true{StatusCode::OK}else{StatusCode::BAD_GATEWAY},Json(v))
}

pub(crate) async fn relay(h:Hub)->Json<V>{
    let data=h.dashboard.usage.report(false).await["data"].take();
    crate::projects::options::observe_usage(&data);
    Json(relay::view(&data))
}
pub(crate) fn default_label(raw:&str)->bool{
    let lower=raw.to_ascii_lowercase();
    let base=lower.strip_suffix(" (이 pc)").or_else(||lower.strip_suffix(" (this pc)")).unwrap_or(&lower);
    matches!(base,""|"claude"|"claude code"|"chatgpt"|"codex"|"chatgpt / codex"|"cursor"|
        "antigravity"|"antigravity ide / cli"|"gemini")
}

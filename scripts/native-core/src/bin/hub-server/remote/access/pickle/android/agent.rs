use super::*;
use std::sync::LazyLock;
mod models;
mod state;
mod api;
mod jobs;
pub(super) use jobs::{jobs,cancel,schedule};
mod execute;
pub(super) use api::handle;
#[cfg(test)]mod tests;
const RUNS:usize=40;
static RUNNING:LazyLock<Mutex<Vec<Arc<Run>>>>=LazyLock::new(||Mutex::new(Vec::new()));
struct Run{
    id:String,dev:String,stamp:String,remote:bool,
    at:Instant,view:Mutex<V>,stop:watch::Sender<bool>,done:watch::Sender<bool>,
    image:Mutex<Option<Vec<u8>>>
}
fn backend_info()->Result<(V,V)>{
    let agent=settings::load()?["android"]["agent"].clone();
    #[cfg(not(test))]let hub=servers::config()?;
    #[cfg(test)]let hub=json!({});
    Ok((models::catalog(&agent,&hub),agent))
}
fn start(h:&Hub,c:Bridge,b:&V)->Result<Response>{
    let goal=clean(text(&b["goal"]),2001);
    if goal.is_empty()||goal.chars().count()>2000||guard::secret_text(&goal)||goal.contains(&h.auth.token){return Err(INVALID)}
    let (all,cfg)=backend_info()?;
    if cfg["enabled"]==false{return Err(DENY)}
    let model=models::choose(&all,&cfg,b,c.remote)?;
    let mode=text(&b["observe"]);
    if !matches!(mode,""|"auto"|"ui"|"vision"|"web"){return Err(INVALID)}
    if mode=="vision"&&(model["external"]==true||c.remote){return Err(DENY)}
    start_run(h,c,b.clone(),model,goal,false)
}
fn start_run(h:&Hub,c:Bridge,params:V,model:V,goal:String,batch:bool)->Result<Response>{
    let lease=lock::acquire(&c.d)?;
    let run=Run::create(&c,&params,&model,goal)?;
    let result=json!({"ok":true,"id":run.id,"status":"running","poll":format!("agent/status?id={}&wait=60",run.id),
        "stop":"POST agent/stop"});
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut cancel=run.stop.subscribe();
        let seconds=run.view.lock().unwrap()["timeout_s"].as_u64().unwrap_or(300);
        let status=if *stop.borrow()||*cancel.borrow(){Ok(("stopped",String::new()))}else{
            tokio::select!{
                biased;
                _=stop.changed()=>Ok(("stopped",String::new())),
                _=cancel.changed()=>Ok(("stopped",String::new())),
                _=tokio::time::sleep(Duration::from_secs(seconds))=>Ok(("timeout",String::new())),
                out=jobs::perform(&run,c,params,model,batch)=>out
            }
        };
        drop(lease);
        run.finish(status);
    });
    Ok((Code::ACCEPTED,Json(result)).into_response())
}

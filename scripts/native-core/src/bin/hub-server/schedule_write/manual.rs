use super::*;
use crate::schedule_term;
mod trim;
mod confirm;
pub use confirm::confirm;
mod prepare;
mod folder;
mod app;
mod event_prompt;
pub fn validate(v:&V)->Result<()>{event_prompt::build(v,&mut json!({}),None).map(|_|())}
mod trigger_worker;
pub use trigger_worker::{watch,notify};
mod timer;
pub use timer::{start,changed};
mod reconcile;
pub use reconcile::recover;
pub async fn run(State(h):State<Hub>,Path(id):Path<String>,req:Request)->Reply{
    if !crate::instance::enabled(h.port,"CCD_SCHEDULES"){return respond(Err(DISABLED))}
    let requested=now();
    let body=match input(req,"runNow").await{Ok(v)=>v,Err(e)=>return e};
    respond(tokio::spawn(async move{
        let info=h.host.info(&h.auth.token).await.map_err(|_|BUSY)?;
        let guard=WRITE.lock().await;
        let hub=h.clone();
        let plan=tokio::task::spawn_blocking(move||{
            let _guard=guard;
            prepare::reserve(&hub,&id,&body,requested,info["terms"].as_array().ok_or(BUSY)?)
        }).await.map_err(|_|BUSY)??;
        dispatch(h,plan).await
    }).await.unwrap_or(Err(BUSY)))
}
async fn dispatch(h:Hub,plan:Plan)->Result<Reply>{
        match plan{
            Plan::Replay(reply)=>Ok(reply),
            Plan::App(item,run)=>app::start(h,item,run).await,
            Plan::Start(item,run,text,at)=>folder::start(h,item,run,text,at).await,
            Plan::Send(payload)=>{
                let url=format!("http://127.0.0.1:{}/schedule-input",h.host.port);
                let sent=h.host.client.post(url).header("x-token",&h.auth.token)
                    .json(&payload).send().await;
                let run=&payload["runId"];
                let receipt=match sent{
                    Ok(r) if r.status().is_client_error()=>json!({"refused":true}),
                    Ok(r) if r.status().is_success()=>r.json::<V>().await.unwrap_or_default(),
                    _=>V::Null
                };
                let result=reconcile::update(&h,run.clone(),receipt).await;
                recover(h);
                result
            }
        }
}
enum Plan{Replay(Reply),App(V,String),Send(V),Start(V,String,String,i64)}
fn reply(status:Status,row:&V,seq:&V)->Reply{
    (status,Json(json!({"run":view::run(row,true),"seq":seq})))
}
fn now()->i64{crate::usage::millis()}
pub(super) fn ms(v:&V)->Option<i64>{
    chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|v|v.timestamp_millis())
}
fn hold_end(s:&V)->Option<i64>{
    if s["state"]=="archived"||s["held"]!=true{return None}
    ms(&s["holdUntil"])
}

#[cfg(test)]
#[test]
fn hold_end_ignores_released_and_archived_schedules(){
    let mut s=json!({"held":true});
    assert_eq!(hold_end(&s),None);
    s["holdUntil"]=json!("2026-12-30T10:00:00Z");
    assert_eq!(hold_end(&s),ms(&s["holdUntil"]));
    s["held"]=json!(false);
    assert_eq!(hold_end(&s),None);
    s["state"]=json!("archived");
    s["held"]=json!(true);
    assert_eq!(hold_end(&s),None);
}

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
    let body=match input(req,"runNow").await{Ok(v)=>v,Err(e)=>return e};
    respond(tokio::spawn(async move{
        let info=h.host.info(&h.auth.token).await.map_err(|_|BUSY)?;
        let guard=WRITE.lock().await;
        let hub=h.clone();
        let plan=tokio::task::spawn_blocking(move||{
            let _guard=guard;
            prepare::reserve(&hub,&id,&body,info["terms"].as_array().ok_or(BUSY)?)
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
fn ms(v:&V)->Option<i64>{
    chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok().map(|v|v.timestamp_millis())
}
fn held_skip(s:&mut V,at:i64)->bool{
    if s["held"]!=true{return false}
    if let Some(until)=s.get("holdUntil").and_then(ms){
        if until<=at{
            s["held"]=json!(false);
            if let Some(o)=s.as_object_mut(){o.remove("holdUntil");}
            return false
        }
    }
    true
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn held_skip_checks_expiry_and_clears(){
        let at=chrono::DateTime::parse_from_rfc3339("2026-12-30T10:00:00Z").unwrap().timestamp_millis();

        let mut plain=json!({"held":false});
        assert!(!held_skip(&mut plain,at));

        let mut indefinite=json!({"held":true});
        assert!(held_skip(&mut indefinite,at));
        assert_eq!(indefinite["held"],true);

        let mut future=json!({"held":true,"holdUntil":"2026-12-30T11:00:00Z"});
        assert!(held_skip(&mut future,at));
        assert_eq!(future["held"],true);

        let mut expired=json!({"held":true,"holdUntil":"2026-12-30T10:00:00Z"});
        assert!(!held_skip(&mut expired,at));
        assert_eq!(expired["held"],false);
        assert!(expired.get("holdUntil").is_none());
    }
}

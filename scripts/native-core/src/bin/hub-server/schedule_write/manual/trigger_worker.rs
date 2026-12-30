use super::*;
use tokio::{sync::Notify,time::{sleep,Duration}};
use std::{path::PathBuf,time::SystemTime};
mod scan;
mod sources;
static CHANGE:Notify=Notify::const_new();
use std::sync::atomic::{AtomicBool,Ordering};
static ACTIVE:AtomicBool=AtomicBool::new(true);
fn active(s:&V)->bool{
    s["state"]=="active" && s["nativeTimer"]==true && s["trigger"]["kind"]=="event"
}
pub fn notify(data:&V){
    let enabled=data["schedules"].as_array().is_some_and(|rows|rows.iter().any(active));
    if ACTIVE.swap(enabled,Ordering::Relaxed)||enabled{CHANGE.notify_one()}
}
type Known=std::collections::HashSet<(String,u64,PathBuf,SystemTime)>;
type Stamp=(PathBuf,Option<SystemTime>);
fn stamp(p:&PathBuf)->Option<SystemTime>{
    std::fs::symlink_metadata(p).ok()?.modified().ok()
}
pub fn watch(h:Hub){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut known=Known::new();
        let mut terms=None;
        let mut ids=sources::Ids::new();
        while !*stop.borrow(){
            let current=terms.clone();
            let port=h.port;
            let result=tokio::task::spawn_blocking(move||scan::next(known,current,port)).await.ok().and_then(Result::ok);
            let (dirs,mut retry,job,cache,wanted)=result.unwrap_or((vec![],true,None,Known::new(),sources::Ids::new()));
            known=cache;
            if ids!=wanted{
                ids=wanted;
                terms=sources::read(&h,&ids).await;
                continue
            }
            if let Some(job)=job{
                retry=true;
                if let Ok(info)=h.host.info(&h.auth.token).await{
                    let guard=WRITE.lock().await;
                    let hub=h.clone();
                    if let Ok(Ok(plan))=tokio::task::spawn_blocking(move||{
                        let _guard=guard;
                        job.commit(&hub,&info)
                    }).await{
                        if let Some(p)=plan{let _=dispatch(h.clone(),p).await;}
                    }
                }
            }
            let mut files=dirs;
            loop{
                tokio::select!{
                    _=stop.changed()=>return,
                    _=CHANGE.notified()=>{terms=sources::read(&h,&ids).await;break},
                    _=sleep(Duration::from_secs(4)),if retry||!files.is_empty()||!ids.is_empty()=>{
                        let next=sources::read(&h,&ids).await;
                        if retry||next!=terms{terms=next;break}
                        if files.is_empty(){continue}
                        let Ok((same,dirs))=tokio::task::spawn_blocking(move||{
                            (files.iter().all(|(p,t)|stamp(p)==*t),files)
                        }).await else{break};
                        if !same{break}
                        files=dirs;
                    }
                }
            }
        }
    });
}

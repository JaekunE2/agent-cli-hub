use super::*;
use tokio::{sync::Notify,time::{sleep,Duration}};
static CHANGE:Notify=Notify::const_new();
pub fn changed(){CHANGE.notify_one()}
pub(super) fn enabled(s:&V)->bool{
    s["state"]=="active"&&s["nativeTimer"]==true&&!view::needs_review(s)
}
fn earliest(data:&V)->Option<(i64,usize)>{
    data["schedules"].as_array()?.iter().enumerate().filter_map(|(i,s)|{
        let timer=enabled(s)&&
            (bound::live(&s["target"])||s["nativeFolder"]==true||s["nativeAppKey"].is_string());
        let next=if timer{ms(&s["nextRunAt"])}else{None};
        Some((next.into_iter().chain(hold_end(s)).min()?,i))
    }).min()
}
pub fn start(h:Hub){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        while !*stop.borrow(){
            let due=tokio::task::spawn_blocking(||db::load().map(|d|earliest(&d))).await.ok().flatten();
            let at=match due{Some(Some((at,_)))=>at,None=>now()+30000,Some(None)=>i64::MAX};
            loop{
                let left=at.saturating_sub(now());
                if left<=0{break}
                tokio::select!{
                    _=stop.changed()=>return,
                    _=CHANGE.notified()=>break,
                    _=sleep(Duration::from_millis(left.min(60000) as u64)),if at!=i64::MAX=>{}
                }
            }
            if at<=now()&&fire(&h).await.is_err(){
                tokio::select!{_=stop.changed()=>return,_=sleep(Duration::from_secs(5))=>{}}
            }
        }
    });
}
async fn fire(h:&Hub)->Result<()>{
    let info=h.host.info(&h.auth.token).await.map_err(|_|BUSY)?;
    let guard=WRITE.lock().await;
    let hub=h.clone();
    let plan=tokio::task::spawn_blocking(move||{
        let _guard=guard;
        due::reserve(&hub,info["terms"].as_array().ok_or(BUSY)?)
    }).await.map_err(|_|BUSY)??;
    if let Some(p)=plan{let _=dispatch(h.clone(),p).await?;}
    Ok(())
}
mod due;

#[cfg(test)]
#[test]
fn review_blocks_dispatch_but_preserves_hold_expiry(){
    let valid=json!({"state":"active","nativeTimer":true,"nativeFolder":true,
        "target":{"cli":"codex"},"nextRunAt":iso(9000).unwrap()});
    let mut old=valid.clone();
    old["nextRunAt"]=json!(iso(1000).unwrap());
    old["target"]["fallbackAccountId"]=json!("former");
    assert_eq!(earliest(&json!({"schedules":[old,valid]})),Some((9000,1)));
    old["held"]=json!(true);
    old["holdUntil"]=json!(iso(5000).unwrap());
    assert_eq!(earliest(&json!({"schedules":[old,valid]})),Some((5000,0)));
    old["trigger"]=json!({"kind":"event","event":"file"});
    assert!(!enabled(&old));
    old["target"]["fallbackAccountId"]=V::Null;
    assert!(enabled(&old));
    old["verification"]=json!({"path":"old.test.js"});
    assert!(!enabled(&old));
}

use super::*;
pub(super) mod deps;
mod queue;
mod events;
mod retry;
mod rollup;
pub(super) use retry::lost;
pub(in crate::projects) use queue::decorate;
pub(super) fn eligible(p:&V,t:&V)->bool{allowed(p,t)&&deps::Graph::new(p).ready(t,true)}
fn allowed(p:&V,t:&V)->bool{
    (p["autopilot"]==true||!text(&t["leaderTurnId"]).is_empty())&&["pausedAt","archivedAt"].iter().all(|k|p[*k].as_u64().unwrap_or(0)==0)&&
    (t["stage"]=="planned"||retry::pending(t))&&t["reviewPaused"]!=true&&t["autoExclude"]!=true&&!t["launchBlock"].is_object()&&
    t["nativeLaunch"].is_null()
}
// Run only after a local save or resume. Reading a board and reconnecting must never start a CLI.
pub(in crate::projects) fn trigger(h:Hub,p:&V){
    if !crate::instance::enabled(h.port,"CCD_AUTOPILOT"){return}
    if p["autopilot"]!=true&&!rows(&p["tasks"]).iter().any(|t|!text(&t["leaderTurnId"]).is_empty()){return}
    let Some(work_guard)=crate::activity::begin(&h,"자동 실행·검토")else{return};
    review::trigger(&h,p);
    let Some(mut driver)=events::begin(p,queue::ready(p))else{return};
    tokio::spawn(async move{
        let _lease=work_guard;
        while let Some(b)=driver.next(){
            if *h.stop.borrow(){return}
            if b["rollup"]==true{
                let hub=h.clone();
                let _=spawn_blocking(move||rollup::collect(&hub,&b)).await;
                continue
            }
            if b["retry"]==true{retry::run(h.clone(),b).await;continue}
            if let Err((_,Json(reason)))=dispatch(h.clone(),b.clone()).await{
                let hub=h.clone();
                let _=spawn_blocking(move||block(&hub,&b,&reason)).await;
            }
        }
    });
}
fn block(h:&Hub,b:&V,reason:&V)->Result<()>{
    if reason["delivery"]=="unconfirmed"||reason["error"]==STALE.1{return Ok(())}
    let _lock=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,b)?;
    let p=&mut data["projects"][i];
    let t=&p["tasks"][j];
    if !eligible(p,t){return Ok(())}
    let own=!text(&t["agent"]).is_empty();
    p["tasks"][j]["launchBlock"]=json!({"agent":if own{&t["agent"]}else{&p["agent"]},
        "source":if own{"task"}else{"project"},"message":reason["error"],"at":now()});
    append(&mut p["tasks"][j],"paused",false);
    let p=p.clone();
    record::save(h,f,data,i)?;
    drop(_lock);
    trigger(h.clone(),&p);
    Ok(())
}

use super::*;
use tokio::sync::Semaphore;

static WAITING:Semaphore=Semaphore::const_new(64);
static ACTIVE:Semaphore=Semaphore::const_new(4);

fn confirm(h:&Hub,mut b:V)->Option<V>{
    let id=b["expectedSessionId"].as_str().filter(|s|files::valid(s))?;
    let rules=policy::read()?;
    if rules.hidden.contains(id)||rules.owners.contains_key(id){return None}
    let src=catalog::lookup(id)?;
    if src.agent!="agy"||!super::super::reader::smart_ready(&src)?{return None}
    let (row,at)={
        let store=index::get(&src)?;
        let mut idx=store.lock().ok()?;
        idx.refresh(&src)?;
        let info=&idx.info;
        if !idx.complete()||info.auto||!info.work.as_ref()?.no_tools(){return None}
        (info.goal.view(id)?,info.goal.agy_report?)
    };
    if at<b["at"].as_i64()?||crate::usage::millis().saturating_sub(at)<4000{return None}
    let saved=book::read(id,None,h)?;
    if saved["enabled"]!=true{return None}
    let view=view::summary(id,saved,Some(row),0);
    let live=&view["recent"][0];
    if live["requestId"]!=b["requestId"]||view["currentId"]!=b["requestId"]||
        live["status"]!="running"||live["confirming"]==true||live["agent"]!="agy"||
        live["history"].as_array()?.last()?["at"]!=at{return None}
    b["reportAt"]=json!(at);
    Some(b)
}
pub(crate) fn observe(h:&Hub,raw:&str){
    if !crate::instance::enabled(h.port,"CCD_AUTOPILOT"){return}
    let Ok(slot)=WAITING.try_acquire()else{return};
    let Ok(b)=serde_json::from_str::<V>(raw)else{return};
    let h=h.clone();
    tokio::spawn(async move{
        let _slot=slot;
        let Ok(_active)=ACTIVE.acquire().await else{return};
        if *h.stop.borrow(){return}
        let hub=h.clone();
        let Ok(Some(b))=tokio::task::spawn_blocking(move||confirm(&hub,b)).await else{return};
        if *h.stop.borrow(){return}
        let url=format!("http://127.0.0.1:{}/chat-input",h.host.port);
        let _=h.host.client.post(url).header("x-token",&h.auth.token)
            .json(&json!({"op":"smart-resume","request":b})).send().await;
    });
}

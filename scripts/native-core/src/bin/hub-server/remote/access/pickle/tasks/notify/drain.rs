use super::*;
use tokio::{runtime::Handle,sync::Notify};
static TX:Notify=Notify::const_new();
pub(in super::super) fn wake(){TX.notify_one()}
pub(in super::super::super) fn start(h:&Hub){pump::start(h,&TX,15,process)}
fn process(h:&Hub)->Result<bool>{
    let db=get()?;
    let Some(all)=db["watchers"].as_object()else{return Ok(false)};
    let mut terms=None;
    let mut retry=false;
    let enabled=settings::load()?["notifySessions"]!=false;
    for (id,entries) in all{
        for w in rows(entries).iter().filter(|v|v["deliveryId"].is_string()){
            if *h.stop.borrow(){return Ok(false)}
            let active=enabled&&now().saturating_sub(w["at"].as_u64().unwrap_or(0))<180000;
            let failed=if active{
                if terms.is_none(){terms=Some(share::live(h))}
                match terms.as_ref().unwrap(){
                    Ok(list)=>send::once(h,id,w,list).unwrap_or(false),
                    Err(_)=>true
                }
            }else{false};
            retry|=send::finish(id,w,failed)?;
        }
    }
    Ok(retry)
}
mod send;

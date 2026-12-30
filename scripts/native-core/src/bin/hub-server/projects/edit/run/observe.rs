use super::*;
use tokio::{sync::broadcast::error::RecvError,time::{sleep,Duration}};
mod answer;
mod apply;
mod status;
pub(in crate::projects) use status::extract;
mod reply;
pub(in crate::projects) use reply::reply_event;
pub(super) use answer::reason;
#[cfg(test)] mod tests;

fn active(h:Hub)->(HashMap<String,bool>,Vec<V>){
    crate::projects::plan::collab::refresh(&h);
    let Some(data)=crate::history::policy::load("data/projects.json")else{return Default::default()};
    let items=if data.is_array(){data.as_ref()}else{&data["projects"]};
    baseline::watch::track(items);
    let ids=rows(items).iter().filter(|p|["pausedAt","archivedAt"].iter().all(|k|p[*k].as_u64().unwrap_or(0)==0))
        .flat_map(|p|rows(&p["tasks"])).filter(|t|t["stage"]=="doing"&&t["reviewPaused"]!=true&&
            t["lastRun"]["endedAt"].is_null()&&!t["lastRun"]["retryRequest"].is_object())
        .filter_map(|t|t["lastRun"]["runId"].as_str().filter(|_|t["lastRun"]["termId"].is_string()).map(|id|(id.to_owned(),t["reviewStatus"]=="awaiting-input")))
        .collect();
    (ids,held::available(items))
}
pub(crate) fn observe(h:Hub){
    let mut bus=h.bus.subscribe();
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut refresh=true;
        let mut startup=true;
        let mut ids=HashMap::new();
        let mut previous=status::Cache::default();
        while !*stop.borrow(){
            if !startup{
                tokio::select!{
                    _=stop.changed()=>return,
                    _=previous.wait()=>{},
                    msg=bus.recv()=>match msg{
                        Ok(("projects",_))|Err(RecvError::Lagged(_))=>refresh=true,
                        Ok(("chat-progress",msg)) if previous.transcript(&msg)=>{},
                        Ok(("overview",_)) if !ids.is_empty()=>{},
                        Err(RecvError::Closed)=>return,
                        _=>continue
                    }
                }
            }
            tokio::select!{_=stop.changed()=>return,_=sleep(Duration::from_millis(260))=>{}}
            while let Ok((name,data))=bus.try_recv(){
                if name=="projects"{refresh=true}
                if name=="chat-progress"{previous.transcript(&data);}
            }
            if refresh{
                let hub=h.clone();
                let (live,ready)=spawn_blocking(move||active(hub)).await.unwrap_or_default();
                ids=live;
                for reply in ready{if *stop.borrow(){return}let _=held::submit(h.clone(),reply).await;}
                refresh=false;
            }
            if !ids.is_empty(){
                tokio::select!{
                    _=stop.changed()=>return,
                    _=status::check(&h,&ids,&mut previous,startup)=>{}
                }
            }else{previous=status::Cache::default()}
            startup=false;
        }
    });
}

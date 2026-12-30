use super::*;
use std::sync::atomic::{AtomicU64,Ordering};
use tokio::{sync::broadcast::error::RecvError,time::{sleep,Duration}};
static EPOCH:AtomicU64=AtomicU64::new(0);
pub(super) fn cancel_stale(){EPOCH.fetch_add(1,Ordering::SeqCst);}
fn merge(revision:u64,mut snapshot:V)->Option<()>{
    let host=snapshot["hostStarted"].as_u64()?;
    let rows=snapshot["terms"].take();
    let items=rows.as_array()?;
    let _guard=IO.lock().ok()?;
    if EPOCH.load(Ordering::SeqCst)!=revision{return Some(())}
    let mut store=db::Store::open(&suffix())?;
    let mut next=vec![];
    let same=|a:&V,b:&V|a["id"]==b["id"]&&a["sessionId"]==b["sessionId"];
    for row in &store.rows{
        if row["snapshotHost"].is_null(){
            next.push(row.clone())
        }else if items.iter().any(|t|t["hibernation"]==true&&same(row,t)){
            let mut sleep=row.clone();
            sleep.as_object_mut()?.remove("snapshotHost");
            next.push(sleep)
        }
    }
    for t in items{
        let Some(mut row)=record::current(t)else{continue};
        if next.iter().any(|r|r["id"]==row["id"]||r["sessionId"]==row["sessionId"]){continue}
        row["snapshotHost"]=host.into();
        next.push(row)
    }
    let seq=snapshot["termSeq"].as_u64()?;
    if next!=store.rows||seq>store.seq{
        store.rows=next;
        store.seq=store.seq.max(seq);
        store.save()?;
    }
    Some(())
}
// PTY emits one overview signal per batch. No scanning or timer while idle.
pub(super) fn start(h:Hub){
    let mut bus=h.bus.subscribe();
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut delay=2;
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                signal=bus.recv()=>match signal{
                    Ok(("overview",_))|Err(RecvError::Lagged(_))=>{},
                    Err(RecvError::Closed)=>return,
                    _=>continue
                }
            }
            tokio::select!{
                _=stop.changed()=>return,
                _=sleep(Duration::from_secs(delay))=>{}
            }
            bus=bus.resubscribe();
            delay=30;
            let revision=EPOCH.load(Ordering::SeqCst);
            let Ok(mut v)=host::call(&h,"checkpoint","checkpoint",&V::Null,&V::Null,false).await else{continue};
            let interests=v["codexActivity"].take();
            if spawn_blocking(move||{
                let saved=merge(revision,v);
                if let Some(ids)=interests.as_array(){crate::dashboard::home::codex::tokens::watch::active(ids)}
                saved
            }).await.ok().flatten().is_none(){
                eprintln!("Terminal recovery snapshot unavailable. Existing data preserved.")
            }
        }
    });
}

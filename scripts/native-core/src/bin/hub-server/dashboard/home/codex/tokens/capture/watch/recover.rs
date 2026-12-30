use super::*;
use std::sync::atomic::{AtomicBool,Ordering};
static RUNNING:AtomicBool=AtomicBool::new(false);

// On the first full ledger query, reconcile ended turns already known to Hub.
// Do not walk the disk, hold the catalog lock or block the requesting client.
pub(in crate::dashboard::home::codex::tokens) fn recover(first:i64){
    if RUNNING.load(Ordering::Relaxed){return}
    let Some(known)=catalog::cached()else{return};
    let Ok(rt)=tokio::runtime::Handle::try_current()else{return};
    if RUNNING.swap(true,Ordering::AcqRel){return}
    rt.spawn(async move{
        let mut source=known.files.iter().filter_map(|src|{
            if src.agent!="codex"{return None}
            let at=src.mtime.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
            (at>=first as u128).then(||json!({"id":src.id,"at":at as u64}))
        });
        loop{
            let mut chunk:Vec<_>=source.by_ref().take(128).collect();
            if chunk.is_empty(){return}
            while !chunk.is_empty(){
                tokio::time::sleep(Duration::from_millis(220)).await;
                let result=tokio::task::spawn_blocking(move||{
                    let consumed=batch(&chunk,first)?;
                    Some(chunk.split_off(consumed))
                }).await;
                let Ok(Some(rest))=result else{RUNNING.store(false,Ordering::Release);return};
                chunk=rest;
            }
        }
    });
}

use super::*;
use crate::{history::cost,sessions};
use std::sync::{LazyLock,Mutex};
mod entry;
type Batch=HashMap<String,String>;
static PENDING:LazyLock<Mutex<Batch>>=LazyLock::new(Default::default);

// Coalesce fresh counters across all linked chats. No background polling or rescanning.
pub(crate) fn note(sid:&str,project:&str){
    if project.is_empty()||project.len()>80{return}
    let Ok(runtime)=tokio::runtime::Handle::try_current()else{return};
    let Ok(mut queue)=PENDING.lock()else{return};
    if queue.len()>=4096||!cost::claim(sid){return}
    let start=queue.is_empty();
    queue.insert(sid.into(),project.into());
    if start{
        runtime.spawn(async{
            tokio::time::sleep(std::time::Duration::from_millis(950)).await;
            let Ok(batch)=PENDING.lock().map(|mut rows|std::mem::take(&mut *rows))else{return};
            let _=tokio::task::spawn_blocking(move||{
                if flush(&batch).is_none(){cost::retry(batch.keys())}
            }).await;
        });
    }
}
fn flush(batch:&Batch)->Option<()>{
    let _guard=sessions::WRITE.write().ok()?;
    let (file,mut data)=edit::transaction::open().ok()?;
    let mut ids=HashSet::new();
    for (pid,link) in data["links"].as_object()?{
        for sid in link["ids"].as_array().into_iter().flatten().filter_map(V::as_str){
            if let Some(owner)=batch.get(sid){if owner!=pid{ids.insert(sid.to_owned());}}
        }
    }
    for id in data["hidden"].as_array()?.iter().filter_map(V::as_str){ids.insert(id.to_owned());}
    let mut changed=false;
    for (sid,pid) in batch{
        if ids.contains(sid)||!data["projects"].as_array()?.iter().any(|p|p["id"]==*pid){continue}
        let Some(link)=data["links"].get_mut(pid.as_str())else{continue};
        if link["deleted"]==true{continue}
        changed|=entry::merge(link,sid);
    }
    if changed{
        file.save(&data).ok()?;
        store::invalidate();
    }
    Some(())
}

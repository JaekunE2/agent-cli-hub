use super::*;
use std::{sync::{Mutex,Arc},time::{Duration,Instant}};
type Runs=HashMap<String,V>;
type Snapshot=Option<(Instant,Arc<Runs>)>;
static TERMS:Mutex<Snapshot>=Mutex::new(None);

// The host already sent a public summary. Never ask a terminal or read a log on a board refresh.
pub(crate) fn record_terms(terms:&[V]){
    let Ok(mut cache)=TERMS.try_lock()else{return};
    let mut map=Runs::new();
    for t in terms{
        let card=&t["projectTask"];
        let Some(sid)=t["sessionId"].as_str().filter(|v|!v.is_empty())else{continue};
        let Some(at)=t["startedAt"].as_u64()else{continue};
        if !card["runId"].is_string()||!t["id"].is_string()||!card["projectId"].is_string()||!card["taskId"].is_string(){continue}
        if map.get(sid).is_some_and(|v|v["startedAt"].as_u64().unwrap_or_default()>at){continue}
        let mut run=pick(t,"startedAt status model agent");
        if !t["exited"].is_null(){run["status"]=json!("exited")}
        run["termId"]=t["id"].clone();
        run["projectId"]=card["projectId"].clone();
        run["taskId"]=card["taskId"].clone();
        if let Some(s)=t["account"]["id"].as_str(){run["account"]=json!(s)}
        map.insert(sid.to_owned(),run);
    }
    *cache=(!map.is_empty()).then(||(Instant::now(),Arc::new(map)));
}
pub(in crate::projects) fn overlay(row:&mut V,source:&V,catalog:Option<&crate::history::catalog::List>){
    super::activity::overlay(row);
    let active=TERMS.try_lock().ok().and_then(|slot|slot.as_ref().filter(|(t,_)|t.elapsed()<Duration::from_secs(15)).map(|v|v.1.clone()));
    let Some(runs)=row["sessionRuns"].as_array_mut()else{return};
    for r in runs{
        let Some(id)=r["sessionId"].as_str()else{continue};
        let mtime=catalog.and_then(|c|c.cached_time(id));
        let term=active.as_ref().and_then(|v|v.get(id));
        if let Some(v)=term.filter(|v|bound(source,r,v)){
            for key in ["termId","status","startedAt","agent","model","account"]{
                if let Some(value)=v.get(key){r[key]=value.clone();}
            }
        }
        if let Some(t)=mtime{r["updatedAt"]=json!(t)}
    }
}
mod check;
use check::bound;

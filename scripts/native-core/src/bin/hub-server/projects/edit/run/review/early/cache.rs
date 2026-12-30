use super::*;
use std::sync::{LazyLock,Mutex};
use tokio::sync::watch::{channel,Receiver,Sender};
struct Entry{at:u64,rx:Receiver<Option<V>>}
static CACHE:LazyLock<Mutex<HashMap<String,Entry>>>=LazyLock::new(Default::default);

pub(super) fn reserve(keys:&[String])->Option<Sender<Option<V>>>{
    let mut map=CACHE.lock().ok()?;
    let at=now();
    map.retain(|_,row|at.saturating_sub(row.at)<20*60*1000);
    if keys.is_empty()||keys.len()+map.len()>256||keys.iter().any(|k|map.contains_key(k)){return None}
    let (tx,rx)=channel(None);
    for key in keys{map.insert(key.clone(),Entry{at,rx:rx.clone()});}
    Some(tx)
}
fn find(key:&str)->Option<Receiver<Option<V>>>{
    let map=CACHE.lock().ok()?;
    let record=map.get(key)?;
    (now().saturating_sub(record.at)<20*60*1000).then(||record.rx.clone())
}
pub(super) fn known(key:&str)->bool{find(key).is_some()}
pub(super) async fn reuse(ev:&mut evidence::Evidence,basis:&str){
    let end=tokio::time::Instant::now()+tokio::time::Duration::from_millis(350);
    for row in &mut ev.items{
        if row["reused"]==true||!row["file"].is_string(){continue}
        let Some(key)=snapshot::key(basis,row,&ev.files)else{continue};
        let Some(mut rx)=find(&key)else{continue};
        if rx.borrow().is_none(){let _=tokio::time::timeout_at(end,rx.changed()).await;}
        let value=rx.borrow();
        let Some(group)=value.as_ref()else{continue};
        if let Some(data)=rows(group).iter().find(|old|old["id"]==row["id"]&&old["reusable"]==true&&
            old["verdict"]=="APPROVE"&&!text(&old["reason"]).is_empty()){
            for k in ["reason","verdict","reusable","startedAt","finishedAt"]{row[k]=data[k].clone()}
            row["reused"]=json!(true);
            row["precheck"]=json!(true);
        }
    }
}

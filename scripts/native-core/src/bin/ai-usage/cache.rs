use super::*;
use std::collections::HashMap;
use sha2::{Digest,Sha256};
use futures_util::{stream,StreamExt};
mod card;
type Slot=Arc<Mutex<Option<(Instant,V)>>>;
pub type Cache=Mutex<HashMap<Vec<u8>,Slot>>;

pub async fn load(s:&App,force:bool,noagy:bool)->Result<Vec<V>>{
    let cfg=store::config(s)?;
    let mut all=if !s.share&&cfg["autoDetect"]==true{store::detect(s.en)}else{vec![]};
    for a in rows(&cfg["accounts"]){
        if !a.is_object()||s.share&&store::private(a){continue}
        let mut a=a.clone();
        a["source"]=json!("manual");
        if a.get("refresh").is_none(){a["refresh"]=json!(true)}
        all.push(a);
    }
    let mut cache=s.cache.lock().await;
    let mut next=HashMap::new();
    let at=Instant::now();
    let mut jobs=vec![];
    for a in all{
        let key=Sha256::digest(a.to_string()).to_vec();
        let slot=next.entry(key.clone()).or_insert_with(||cache.remove(&key).unwrap_or_default()).clone();
        jobs.push(async move{
            let mut hit=slot.lock().await;
            if let Some((t,v))=&*hit{
                if *t>=at||t.elapsed()<ttl(text(&a["type"]),force){return v.clone()}
            }
            let value=card::get(s,&a).await;
            *hit=Some((Instant::now(),value.clone()));
            value
        });
    }
    *cache=next;
    drop(cache);
    let mut values:Vec<V>=stream::iter(jobs).buffered(8).collect().await;
    if !s.share&&!noagy{
        if let Some(v)=card::agy(s){values.push(v)}
    }
    let memos=store::read(&s.dir.join("memos.json")).unwrap_or_default();
    for v in &mut values{v["memo"]=json!(text(&memos[text(&v["id"])]))}
    Ok(values)
}
pub fn ttl(kind:&str,force:bool)->Duration{
    Duration::from_secs(match(kind,force){
        ("claude-token",true)=>30,(_,true)=>0,("claude-token",false)=>300,
        ("gemini"|"meshy",false)=>600,_=>30
    })
}

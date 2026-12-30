use super::*;
use std::{collections::HashMap,sync::{LazyLock,Mutex},time::{Duration,Instant}};
// Only retain the four sanitized snippets. The transcript still checks visibility,
// version and message edits on every poll before an unchanged page can be reused.
#[derive(Clone)]
struct Page {saved:Instant,etag:String,snippets:Vec<V>}
static CACHE:LazyLock<Mutex<HashMap<String,Page>>>=LazyLock::new(Default::default);
fn select(messages:&V,token:&str)->Vec<V>{
    let recent=rows(messages).iter().rev().filter_map(|m|item(m,token));
    let mut list=recent.clone().take(4).collect::<Vec<_>>();
    if !list.iter().any(|m|m["role"]=="assistant"){
        if let Some(reply)=recent.skip(4).find(|v|v["role"]=="assistant"){
            list.truncate(3);
            list.push(reply)
        }
    }
    list.reverse();
    list
}
pub(super) fn load(id:&str,token:&str)->Vec<V>{
    let key=format!("{}:{id}",crate::schedule::storage::digest(token.as_bytes()));
    let cached=CACHE.lock().ok().and_then(|mut m|{
        m.retain(|_,row|row.saved.elapsed()<Duration::from_secs(60));
        m.get(&key).cloned()
    });
    let mut query=Params::from([("id".into(),id.into()),("limit".into(),"40".into())]);
    if let Some(row)=&cached{query.insert("ifTag".to_owned(),row.etag.clone());}
    let data=crate::history::transcript::read(&query,true).unwrap_or_default();
    if let Some(row)=cached.filter(|row|data["unchanged"]==true&&data["etag"]==row.etag){
        return row.snippets
    }
    let snippets=select(&data["messages"],token);
    if let Ok(mut cache)=CACHE.lock(){
        cache.remove(&key);
        if let Some(etag)=data["etag"].as_str(){
            if cache.len()>=48{
                let oldest=cache.iter().min_by_key(|(_,v)|v.saved).map(|(k,_)|k.clone());
                if let Some(old)=oldest{cache.remove(&old);}
            }
            cache.insert(key,Page{saved:Instant::now(),etag:etag.into(),snippets:snippets.clone()});
        }
    }
    snippets
}

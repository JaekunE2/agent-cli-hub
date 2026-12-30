use super::*;
use std::{fs,path::PathBuf,sync::{LazyLock,Mutex},time::{Instant,SystemTime,Duration}};

#[derive(Eq,PartialEq)]
struct Stamp(u64,SystemTime,Option<SystemTime>);
fn stamp(p:&Path)->Option<Stamp>{
    let meta=fs::symlink_metadata(p).ok()?;
    if !meta.is_file()||meta.len()>512*1024{return None}
    Some(Stamp(meta.len(),meta.modified().ok()?,meta.created().ok()))
}
#[derive(Clone,Copy)]
pub(super) enum Count{Binary,Lines(usize)}
struct Entry{signature:Stamp,seen:Instant,count:Count}
static CACHE:LazyLock<Mutex<HashMap<PathBuf,Entry>>>=LazyLock::new(||Mutex::new(HashMap::new()));
const LIFE:Duration=Duration::from_secs(15);

// Only line badges may reuse this cache. Opening or changing a file always re-reads it.
pub(super) fn count(root:&str,name:&str)->Option<Count>{
    if !valid_file(name){return None}
    let p=Path::new(root).join(name);
    if !files::directory(p.parent()?).ok()?{return None}
    let signature=stamp(&p)?;
    if let Ok(cache)=CACHE.lock(){
        if let Some(v)=cache.get(&p){
            if v.signature==signature&&v.seen.elapsed()<LIFE{return Some(v.count)}
        }
    }
    let b=files::read(&p,512*1024).ok()??;
    if stamp(&p)?!=signature{return None}
    let count=if b.iter().take(8000).any(|v|*v==0){Count::Binary}else{
        Count::Lines(b.iter().filter(|v|**v==10).count()+usize::from(!b.is_empty()&&!b.ends_with(b"\n")))
    };
    if let Ok(mut cache)=CACHE.lock(){
        if cache.len()>=512{cache.retain(|_,v|v.seen.elapsed()<LIFE)}
        if cache.len()>=512{
            if let Some(old)=cache.iter().min_by_key(|(_,v)|v.seen).map(|(p,_)|p.clone()){cache.remove(&old);}
        }
        cache.insert(p,Entry{signature,seen:Instant::now(),count});
    }
    Some(count)
}

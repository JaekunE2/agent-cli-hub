use super::*;
use crate::{library::files as disk,schedule::storage::digest,user_data::protect};
use std::io::Read;
mod record;
use record::Record;

const DIR:&str="data/search-docs-v1";
const MAGIC:&[u8]=b"HUB-SEARCH-1\n";
const LIMIT:usize=256*1024;
fn eligible(src:&Source,stamp:Stamp)->bool{
    stamp.2>=64*1024&&matches!(src.agent,"codex"|"claude"|"agy")&&
    !src.id.is_empty()&&src.id.len()<=80
}
fn slot(src:&Source)->Option<PathBuf>{
    // At most 256 files. A collision can only evict an older cache entry.
    let key=digest(src.id.as_bytes());
    Some(std::env::current_dir().ok()?.join(DIR).join(format!("{}.bin",&key[..2])))
}
fn bind(src:&Source,stamp:Stamp,token:&str,boundary:&str)->String{
    let id=digest(format!("{:?}|{:?}|{}|{}|{}|{}",src.path,stamp,src.id,src.agent,token,boundary).as_bytes());
    format!("Hub Search v1|{}|{id}",now()/86_400_000)
}
pub(super) fn restore(doc:&mut Doc,src:&Source,stamp:Stamp,token:&str,r:&mut Reader)->bool{
    if !eligible(src,stamp){return false}
    let mut read=||->Option<Record>{
        let dest=slot(src)?;
        if !disk::directory(dest.parent()?).ok()?{return None}
        let raw=disk::read(&dest,LIMIT).ok()??;
        let encrypted=raw.strip_prefix(MAGIC)?;
        let packed=protect(encrypted,&bind(src,stamp,token,&r.boundary(stamp.2)?),false)?;
        let mut zip=flate2::read::MultiGzDecoder::new(&packed[..]).take(6*1024*1024);
        let mut data=Vec::new();
        zip.read_to_end(&mut data).ok()?;
        if zip.limit()==0||load::stamp(src)?!=stamp{return None}
        serde_json::from_slice(&data).ok()
    };
    let Some(data)=read()else{return false};
    data.apply(doc,stamp.2)
}

pub(super) fn save(doc:&Doc,src:&Source,stamp:Stamp,token:&str){
    static LIMITER:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    if !eligible(src,stamp)||doc.items.is_empty()||doc.bytes>1024*1024{return}
    let Ok(slot_guard)=LIMITER.try_acquire()else{return};
    let (src,data,binding)=(src.clone(),Record::from(doc),bind(src,stamp,token,&doc.boundary));
    tokio::task::spawn_blocking(move||{
        let _slot=slot_guard;
        let _=data.write(&src,stamp,&binding);
    });
}

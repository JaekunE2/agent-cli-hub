use super::*;
use std::{collections::HashMap,fs,io::Read,sync::Mutex,time::SystemTime};
type Stamp=(SystemTime,Option<SystemTime>,u64);
mod capacity;
mod gate;
#[cfg(test)] mod tests;
pub(super) use gate::{Gate,deliver};
type Runs=HashMap<String,Arc<capacity::Run>>;
static CACHE:Mutex<Option<(Stamp,Runs)>>=Mutex::new(None);
const FILE:&str="data/projects.json";
const LIMIT:u64=32*1024*1024;
fn stamp()->Option<Stamp>{
    for path in ["data",FILE]{
        let m=fs::symlink_metadata(path).ok()?;
        if m.is_symlink(){return None}
        #[cfg(windows)]{
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes()&0x400!=0{return None}
        }
        if path==FILE&&m.is_file()&&m.len()<=LIMIT{return Some((m.modified().ok()?,m.created().ok(),m.len()))}
    }
    None
}
fn read(key:Stamp)->Option<Runs>{
    let mut buf=Vec::new();
    fs::File::open(FILE).ok()?.take(LIMIT+1).read_to_end(&mut buf).ok()?;
    if key!=stamp()?||buf.len() as u64!=key.2{return None}
    let data:V=serde_json::from_slice(buf.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&buf)).ok()?;
    let mut runs=Runs::new();
    for p in data["projects"].as_array()?{
        if ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0){continue}
        capacity::record(p,&mut runs)?;
    }
    Some(runs)
}
// Only chat submissions hit the cached ownership index. Raw keystrokes do not touch it.
fn lookup(card:&V,id:&str,started:u64)->Option<Arc<capacity::Run>>{
    let mut cache=CACHE.lock().ok()?;
    let key=stamp()?;
    if !cache.as_ref().is_some_and(|p|p.0==key){*cache=Some((key,read(key)?))}
    let r=cache.as_ref()?.1.get(card["runId"].as_str()?)?;
    (card["projectId"]==r.project&&card["taskId"]==r.task&&r.term==id&&r.started.is_none_or(|t|t==started)).then(||r.clone())
}
pub(crate) fn valid(card:&V,id:&str,started:u64)->Option<()>{
    lookup(card,id,started).map(|_|())
}

use super::*;
use crate::history::parse;
use std::{sync::LazyLock,io::{Read,Seek,SeekFrom},time::SystemTime};
type Entries=HashMap<String,(SystemTime,bool)>;
static CACHE:LazyLock<Mutex<Entries>>=LazyLock::new(Default::default);
pub(super) fn check(src:&Source)->bool{
    if let Ok(cache)=CACHE.lock(){
        if let Some((stamp,yes))=cache.get(&src.id){
            if *stamp==src.mtime{return *yes}
        }
    }
    let Some(info)=catalog::preview(src)else{return false};
    let ok=!info.auto&&src.agent!="gemini"&&last_answer(src)==Some(true);
    if let Ok(mut cache)=CACHE.lock(){
        if cache.len()>=10000{cache.clear()}
        cache.insert(src.id.clone(),(src.mtime,ok));
    }
    ok
}
// Eligibility needs only the last conversation entry, not a complete transcript index.
fn last_answer(src:&Source)->Option<bool>{
    let mut f=src.file()?;
    let meta=f.metadata().ok()?;
    if meta.modified().ok()?!=src.mtime{return None}
    let mut end=meta.len();
    let mut carry=vec![];
    let mut info=parse::Info::default();
    while end>0{
        let start=end.saturating_sub(32768);
        let mut bytes=vec![0;(end-start) as usize];
        f.seek(SeekFrom::Start(start)).ok()?;
        f.read_exact(&mut bytes).ok()?;
        for line in bytes.rsplit(|b|*b==b'\n'){
            let first=line.as_ptr()==bytes.as_ptr();
            if first&&start>0{
                if line.len()+carry.len()>8*1024*1024{return None}
                carry.extend(line.iter().rev());
                break
            }
            let raw=if carry.is_empty(){line}else{
                carry.extend(line.iter().rev());
                carry.reverse();
                carry.as_slice()
            };
            if let Some(v)=parse::row(src.agent,raw,&mut info,false){
                return Some(v["role"]=="assistant"&&!text(&v["text"]).starts_with('⚙'))
            }
            carry.clear();
        }
        end=start;
    }
    None
}

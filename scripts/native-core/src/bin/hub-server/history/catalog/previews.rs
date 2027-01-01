use super::*;
use std::{path::PathBuf,time::SystemTime,sync::LazyLock};
type Preview=Arc<Mutex<Option<(SystemTime,Info)>>>;
type Summaries=HashMap<PathBuf,(Instant,Preview)>;
static SUMMARIES:LazyLock<Mutex<Summaries>>=LazyLock::new(Default::default);
pub(super) fn get(src:&Source,len:Option<u64>,budget:&mut usize)->Option<Info>{
    let slot={
        let mut cache=SUMMARIES.lock().ok()?;
        if cache.len()>=2000&&!cache.contains_key(&src.path){
            let mut ages:Vec<_>=cache.values().map(|(at,_)|*at).collect();
            let boundary=*ages.select_nth_unstable(199).1;
            cache.retain(|_,(at,_)|*at>boundary);
        }
        let row=cache.entry(src.path.clone()).or_insert_with(||(Instant::now(),Preview::default()));
        row.0=Instant::now();
        row.1.clone()
    };
    let mut entry=slot.lock().ok()?;
    if let Some((mtime,info))=entry.as_mut(){
        if *mtime==src.mtime&&len.is_none_or(|n|n==info.sample_len){
            extend(src,info,budget);
            return Some(info.clone())
        }
    }
    let mut info=if src.agent=="gemini"{super::super::gemini::preview(src)?}else{reader::preview(src)?};
    extend(src,&mut info,budget);
    if entry.as_ref().is_none_or(|(ts,_)|src.mtime>=*ts){
        *entry=Some((src.mtime,info.clone()));
    }
    Some(info)
}

// Long tool replies may push a turn's context past the preview. Prefer the
// existing transcript index, otherwise make one bounded read per revision.
fn extend(src:&Source,info:&mut Info,budget:&mut usize){
    if info.model.is_some()||info.sample_len<=65536||info.auto||
        info.declared_id.as_ref().is_some_and(|id|id!=&src.id){return}
    info.model=super::super::index::model(src,info.sample_len);
    if info.model.is_some()||info.extended||*budget==0{return}
    *budget-=1;
    let Some(mut r)=reader::Reader::open(src)else{return};
    if r.len()!=info.sample_len{return}
    let start=r.len().saturating_sub(512*1024);
    let Some(data)=r.evidence(start,(r.len()-start)as usize)else{return};
    info.model=super::super::model::latest(src,data,start!=0);
    info.extended=true;
}


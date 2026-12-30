use super::*;
use std::{path::PathBuf,time::SystemTime,sync::LazyLock};
type Preview=Arc<Mutex<Option<(SystemTime,Info)>>>;
type Summaries=HashMap<PathBuf,(Instant,Preview)>;
static SUMMARIES:LazyLock<Mutex<Summaries>>=LazyLock::new(Default::default);
pub(super) fn get(src:&Source)->Option<Info>{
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
    if let Some((mtime,info))=entry.as_ref(){
        if *mtime==src.mtime{return Some(info.clone())}
    }
    let info=if src.agent=="gemini"{super::super::gemini::preview(src)?}else{reader::preview(src)?};
    if entry.as_ref().is_none_or(|(ts,_)|src.mtime>=*ts){
        *entry=Some((src.mtime,info.clone()));
    }
    Some(info)
}


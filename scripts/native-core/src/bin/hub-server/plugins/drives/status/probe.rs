use super::*;
use std::{sync::LazyLock,time::Instant};

#[derive(Default)]
struct Entry{active:bool,last:Option<(Instant,bool)>}
static CACHE:LazyLock<Mutex<HashMap<String,Entry>>>=LazyLock::new(Default::default);

pub(super) async fn letter(d:&'static Drive,refresh:bool)->Option<bool>{
    let key=d.letter.as_ref()?;
    let previous={
        let mut cache=CACHE.lock().ok()?;
        let entry=cache.entry(key.to_ascii_uppercase()).or_default();
        let old=entry.last.map(|r|r.1);
        if entry.active{return if refresh{None}else{old}}
        if !refresh&&entry.last.is_some_and(|r|r.0.elapsed()<Duration::from_secs(60)){return old}
        entry.active=true;
        old
    };
    let check=spawn_blocking(move||{
        let up=std::path::Path::new(&format!("{key}\\")).is_dir();
        if let Ok(mut cache)=CACHE.lock(){
            let e=cache.entry(key.to_ascii_uppercase()).or_default();
            e.active=false;
            e.last=Some((Instant::now(),up));
        }
        up
    });
    match tokio::time::timeout(Duration::from_millis(1500),check).await{
        Ok(Ok(value))=>Some(value),
        _ if refresh=>None,
        _=>previous
    }
}

use super::*;
use std::{fs,sync::Mutex,time::{Duration,Instant,SystemTime}};
use crate::sessions::disk::File;

static LAST:[Mutex<Option<Instant>>;2]=[const{Mutex::new(None)};2];
pub(super) fn schedule(dir:PathBuf,launch:bool){
    let Ok(mut last)=LAST[launch as usize].try_lock()else{return};
    if last.is_some_and(|at|at.elapsed()<Duration::from_secs(3600)){return}
    let Ok(rt)=tokio::runtime::Handle::try_current()else{return};
    *last=Some(Instant::now());
    rt.spawn_blocking(move||sweep(dir,SystemTime::now()));
}
fn digest_name(s:&str)->bool{
    s.len()==64&&s.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())
}
pub(super) fn sweep(dir:PathBuf,now:SystemTime){
    let Ok(list)=fs::read_dir(dir)else{return};
    for entry in list.flatten(){
        if !entry.file_name().to_str().and_then(|s|s.strip_suffix(".json")).is_some_and(digest_name){continue}
        let path=entry.path();
        let Some(m)=crate::history::files::plain(&path)else{continue};
        let Some(age)=m.modified().ok().and_then(|v|now.duration_since(v).ok())else{continue};
        if age<=Duration::from_secs(7*86400)||!m.is_file()||m.len()>8192{continue}
        let Ok(file)=File::open(&path)else{continue};
        let Ok(Some(doc))=file.read()else{continue};
        // A pending reservation may be the only thing preventing a duplicate command.
        if doc["result"]["ok"]!=true||!doc["hash"].as_str().is_some_and(digest_name){continue}
        if crate::history::files::plain(&path).is_some_and(|v|v.modified().ok()==m.modified().ok()&&v.len()==m.len()){
            let _=file.remove();
        }
    }
}

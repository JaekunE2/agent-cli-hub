use super::*;
use std::{path::Path,time::SystemTime,collections::HashMap,sync::LazyLock};
#[derive(Default,Clone)]
pub struct Info{pub name:String,pub description:String,pub hidden:bool}
pub fn parse(src:&str)->Info{
    let mut lines=src.trim_start_matches('\u{feff}').lines();
    if lines.next()!=Some("---"){return Info::default()}
    let mut out=Info::default();
    let mut multi=false;
    for line in lines {
        if line=="---"{
            out.description=out.description.chars().take(260).collect();
            return out
        }
        if multi && (line.trim().is_empty() || line.starts_with([' ','\t'])){
            if !line.trim().is_empty(){
                if !out.description.is_empty(){out.description.push(' ')}
                out.description.push_str(line.trim())
            }
            continue
        }
        multi=false;
        let Some((key,raw))=line.split_once(':') else{continue};
        let s=raw.trim().trim_matches(['\'','"']).trim();
        match key{
            "description" if matches!(s,"|"|">"|"|-"|">-"|"|+"|">+")=>multi=true,
            "description"=>out.description=s.to_owned(),
            "name"=>out.name=s.to_owned(),
            _ if key.eq_ignore_ascii_case("user-invocable")=>out.hidden=s.eq_ignore_ascii_case("false"),
            _=>()
        }
    }
    Info::default()
}

type Entries=HashMap<std::path::PathBuf,(SystemTime,u64,Info)>;
static CACHE:LazyLock<Mutex<Entries>>=LazyLock::new(Mutex::default);
pub fn info(path:&Path)->Option<Info>{
    let m=crate::history::files::plain(path)?;
    if !m.is_file() || m.len()>262144{return None}
    let t=m.modified().ok()?;
    {
        let cache=CACHE.lock().ok()?;
        if let Some((stamp,n,info))=cache.get(path){
            if *stamp==t && *n==m.len(){return Some(info.clone())}
        }
    }
    let bytes=crate::library::files::read(path,262144).ok()??;
    let v=parse(std::str::from_utf8(&bytes).ok()?);
    let mut cache=CACHE.lock().ok()?;
    if cache.len()>=1024{cache.clear()}
    cache.insert(path.to_owned(),(t,m.len(),v.clone()));
    Some(v)
}

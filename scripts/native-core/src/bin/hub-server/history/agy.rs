use super::{Source,files,parse::Info,V,json};
use crate::library::files as local;
use std::{collections::HashMap,sync::{LazyLock,Mutex},time::{Duration,Instant,SystemTime}};
const CACHE_TTL:Duration=Duration::from_secs(10);
const CACHE_MAX:usize=2048;
static CLI_CACHE:LazyLock<Mutex<HashMap<String,(Instant,bool)>>>=LazyLock::new(Default::default);
static ENRICH_CACHE:LazyLock<Mutex<HashMap<String,(Instant,SystemTime,bool,String,Vec<String>)>>>=LazyLock::new(Default::default);
mod summary;
pub(in crate::history) use summary::children;
mod folders;

pub(super) fn user(raw:&str)->&str{
    let body=raw.split_once("<USER_REQUEST>").map_or(raw,|(_,s)|s);
    body.split("</USER_REQUEST>").next().unwrap_or_default()
        .split("<ADDITIONAL_METADATA>").next().unwrap_or_default()
        .split("<USER_SETTINGS_CHANGE>").next().unwrap_or_default().trim()
}

// A read must not take a write-excluding archive lock on the live CLI log or DB.
pub(super) fn live(path:&std::path::Path)->Option<std::fs::File>{
    if !files::plain(path)?.is_file(){return None}
    let mut options=std::fs::OpenOptions::new();
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT);
    }
    let handle=options.read(true).open(path).ok()?;
    crate::archive::file::single(&handle).then_some(handle)
}

// Only a matching CLI store can be resumed. IDE transcripts remain readable.
fn cli_probe(sid:&str)->bool{
    let Some(home)=std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")).ok()else{return false};
    let Some(root)=local::absolute(&home).ok().map(|p|p.join(".gemini/antigravity-cli/conversations"))else{return false};
    if !local::directory(&root).is_ok_and(|ok|ok){return false}
    ["db","pb"].iter().any(|ext|{
        let path=root.join(format!("{sid}.{ext}"));
        live(&path).and_then(|f|f.metadata().ok()).is_some_and(|m|m.len()>0)
    })
}

pub(crate) fn cli(sid:&str)->Option<()>{
    if !files::valid(sid){return None}
    if let Ok(cache)=CLI_CACHE.lock(){
        if let Some((at,has))=cache.get(sid){
            if at.elapsed()<CACHE_TTL{return has.then_some(())}
        }
    }
    let has=cli_probe(sid);
    if let Ok(mut cache)=CLI_CACHE.lock(){
        if cache.len()>=CACHE_MAX{cache.clear()}
        cache.insert(sid.to_owned(),(Instant::now(),has));
    }
    has.then_some(())
}

pub(super) fn enrich(src:&Source,info:&mut Info){
    if src.agent!="agy"{return}
    if let Ok(cache)=ENRICH_CACHE.lock(){
        if let Some((at,mtime,ide_only,title,dirs))=cache.get(&src.id){
            if at.elapsed()<CACHE_TTL&&*mtime==src.mtime{
                info.ide_only=*ide_only;
                if info.title.is_empty()&&!title.is_empty(){info.title=title.clone()}
                if dirs.len()==1{info.cwd=dirs[0].clone()}
                else if !dirs.is_empty(){info.observed_dirs=dirs.clone()}
                return
            }
        }
    }
    let ide_only=cli(&src.id).is_none();
    info.ide_only=ide_only;
    let row=summary::get(src);
    let (title,dirs)=row.map_or_else(||(String::new(),Vec::new()),|r|(r.title,r.dirs));
    if info.title.is_empty()&&!title.is_empty(){info.title=title.clone()}
    if dirs.len()==1{info.cwd=dirs[0].clone()}
    else if !dirs.is_empty(){info.observed_dirs=dirs.clone()}
    if let Ok(mut cache)=ENRICH_CACHE.lock(){
        if cache.len()>=CACHE_MAX{cache.clear()}
        cache.insert(src.id.clone(),(Instant::now(),src.mtime,ide_only,title,dirs));
    }
}

pub(super) fn describe(v:&mut V,info:&Info,remote:bool){
    if info.ide_only{v["ideOnly"]=true.into()}
    if !remote&&!info.observed_dirs.is_empty(){v["observedDirs"]=json!(info.observed_dirs)}
}

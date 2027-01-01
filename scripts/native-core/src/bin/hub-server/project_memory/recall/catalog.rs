use super::*;
use std::{collections::{BTreeMap,HashMap},sync::{Arc,Mutex},time::Instant};
type Rows=BTreeMap<String,(std::time::SystemTime,Arc<str>)>;
#[derive(Default)]
struct Catalog{
    pages:Rows,checked:Option<Instant>,scanning:bool,revision:u64
}
type Entry=Arc<Mutex<Catalog>>;
static CACHE:LazyLock<Mutex<HashMap<PathBuf,Entry>>>=LazyLock::new(Default::default);

pub(super) fn read(dir:&Path,id:&str,token:&str)->Option<String>{
    let bytes=files::read(&dir.join(id),65536).ok()??;
    let s=std::str::from_utf8(&bytes).ok()?;
    Some(cut(&clean(s,token),1400))
}
pub(super) fn completed(dir:&Path,sid:&str,token:&str)->Option<Vec<String>>{
    let links=links::load().ok()?;
    let mut ids=fs::read_dir(dir).ok()?.filter_map(|e|e.ok()?.file_name().into_string().ok())
        .filter(|id|notes::ID.is_match(id)).collect::<Vec<_>>();
    ids.sort_unstable();
    Some(ids.into_iter().rev().take(128).filter(|id|{
        let Some(raw)=read(dir,id,token)else{return false};
        let (body,session,_)=links.parse(&raw);
        session==sid&&body.split_once("\n\n").is_some_and(|(title,pair)|{
            title.ends_with(" · Auto codex")&&pair.starts_with("사용자 요청 · ")&&pair.contains("\n작업 응답 · ")
        })
    }).take(3).collect())
}
pub(in crate::project_memory) fn changed(dir:&Path,id:&str,body:Option<&str>){
    let Some(state)=CACHE.lock().ok().and_then(|m|m.get(dir).cloned())else{return};
    if let Ok(mut c)=state.lock(){
        c.revision+=1;
        if let Some(s)=body{
            c.pages.insert(id.to_owned(),(std::time::UNIX_EPOCH,cut(s,1400).into()));
            if c.pages.len()>4096{c.pages.pop_first();}
        }
        else{c.pages.remove(id);}
    };
}
fn refresh(dir:&Path,state:&Entry,token:&str,rev:u64)->Option<()>{
    let mut ids=fs::read_dir(dir).ok()?.filter_map(|e|e.ok()?.file_name().into_string().ok())
        .filter(|id|notes::ID.is_match(id)).collect::<Vec<_>>();
    ids.sort_unstable_by(|a,b|b.cmp(a));
    let mut old=state.lock().ok()?.pages.clone();
    let mut pages=Rows::new();
    for id in ids.iter().take(4096){
        let Some(meta)=history::files::plain(&dir.join(id))else{continue};
        let Ok(at)=meta.modified()else{continue};
        let raw=old.remove(id).filter(|(date,_)|*date==at).map(|(_,body)|body)
            .or_else(||read(dir,id,token).map(Arc::from));
        if let Some(raw)=raw{pages.insert(id.clone(),(at,raw));}
    }
    let mut c=state.lock().ok()?;
    if c.revision==rev{c.pages=pages;c.checked=Some(Instant::now())}
    Some(())
}
pub(super) fn load(dir:&Path,token:&str)->Option<Rows>{
    let state={
        let mut cache=CACHE.lock().ok()?;
        if !cache.contains_key(dir)&&cache.len()>=8{
            let p=cache.keys().next()?.clone();
            cache.remove(&p);
        }
        cache.entry(dir.to_owned()).or_default().clone()
    };
    let mut c=state.lock().ok()?;
    if !c.scanning&&c.checked.is_none_or(|v|v.elapsed()>Duration::from_secs(60)){
        c.scanning=true;
        let (rev,entry,dir,token)=(c.revision,state.clone(),dir.to_owned(),token.to_owned());
        tokio::task::spawn_blocking(move||{
            let _=refresh(&dir,&entry,&token,rev);
            if let Ok(mut c)=entry.lock(){c.scanning=false};
        });
    }
    c.checked.map(|_|c.pages.clone())
}

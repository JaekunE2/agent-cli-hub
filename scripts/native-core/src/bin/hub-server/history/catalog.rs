use super::{Source,files,reader,parse::Info};
use std::{sync::{Mutex,Arc},time::{Instant,Duration},collections::HashMap};
#[derive(Clone)]
pub struct List{pub files:Arc<Vec<Source>>,by_id:Arc<HashMap<String,usize>>,at:Instant}
impl List{
    pub(super) fn get(&self,id:&str)->Option<&Source>{self.files.get(*self.by_id.get(id)?)}
    pub(crate) fn cached_time(&self,id:&str)->Option<u64>{
        let source=self.files.get(*self.by_id.get(id)?)?;
        source.mtime.duration_since(std::time::UNIX_EPOCH).ok().map(|d|d.as_millis() as u64)
    }
}
static LIST:Mutex<Option<List>>=Mutex::new(None);
pub(crate) fn cached()->Option<List>{LIST.try_lock().ok()?.clone()}
pub fn list(force:bool)->Option<List>{
    static DISCOVER:Mutex<()>=Mutex::new(());
    let requested=Instant::now();
    let cached=||LIST.lock().ok()?.as_ref()
        .filter(|d|d.at>=requested||!force&&d.at.elapsed()<Duration::from_secs(10)).cloned();
    if let Some(data)=cached(){return Some(data)}
    // Open transcripts can keep using their known source during a refresh.
    let _scan=DISCOVER.lock().ok()?;
    if let Some(data)=cached(){return Some(data)}
    let files=Arc::new(files::discover());
    let by_id=Arc::new(files.iter().enumerate().map(|(i,s)|(s.id.clone(),i)).collect());
    let data=List{files,by_id,at:Instant::now()};
    *LIST.lock().ok()?=Some(data.clone());
    Some(data)
}
// A proven new launch can arrive between normal catalog refreshes.
static BOUND:Mutex<std::collections::VecDeque<Source>>=Mutex::new(std::collections::VecDeque::new());
pub(super) fn remember(src:Source){
    if let Ok(mut rows)=BOUND.lock(){
        rows.retain(|s|s.id!=src.id);
        rows.push_front(src);
        rows.truncate(128);
    }
}
// Repeated polls for one open conversation never need a directory walk.
fn known(id:&str)->Option<Source>{
    if let Some(s)=BOUND.lock().ok()?.iter().find(|src|src.id==id){return Some(s.clone())}
    LIST.lock().ok()?.as_ref()?.get(id).cloned()
}
pub fn lookup(id:&str)->Option<Source>{
    known(id).or_else(||list(false)?.get(id).cloned())
}
// On a cold hub a reconnect can precede the first recent list. Prime the
// catalog once, never rediscover an unknown session on every overview poll.
pub(super) fn live_model(id:&str,agent:&str)->Option<super::model::Hint>{
    let mut src=known(id).or_else(||{
        if LIST.lock().ok()?.is_some(){return None}
        list(false)?.get(id).cloned()
    })?;
    if src.agent!=agent{return None}
    let meta=src.file()?.metadata().ok()?;
    src.mtime=meta.modified().ok()?;
    let info=previews::get(&src,Some(meta.len()),&mut 1)?;
    if info.auto{return None}
    info.model
}
// Recheck the selected file, including sessions cached at first bind, without rescanning the tree.
pub(crate) fn current(id:&str)->Option<Source>{
    let mut src=lookup(id)?;
    src.mtime=src.file()?.metadata().ok()?.modified().ok()?;
    Some(src)
}
mod previews;
pub fn preview(src:&Source)->Option<Info>{
    recent(src,&mut 0)
}
pub(super) fn recent(src:&Source,budget:&mut usize)->Option<Info>{
    let mut summary=previews::get(src,None,budget)?;
    super::agy::enrich(src,&mut summary);
    Some(summary)
}


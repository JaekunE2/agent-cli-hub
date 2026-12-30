use super::*;
use crate::library::files;
use std::{
    collections::VecDeque,
    sync::{Arc,Mutex,OnceLock,atomic::{AtomicBool,Ordering}},
    time::{Duration,Instant},
};
use tempfile::{NamedTempFile,TempDir};
mod target;
mod save;
mod progress;

const TTL:Duration=Duration::from_secs(30*60);
const MAX:usize=52*1024*1024;
static JOBS:Mutex<VecDeque<Job>>=Mutex::new(VecDeque::new());

#[derive(Clone)]
pub(super) struct Job(Arc<Entry>);
struct Entry{
    id:String,
    app_id:String,
    dir:PathBuf,
    _temp:Option<TempDir>,
    output:PathBuf,
    view:Mutex<V>,
    saving:AtomicBool,
    digest:OnceLock<String>,
    finished:OnceLock<Instant>,
}

pub(super) fn info(app:&V)->Result<V,Fail>{
    Ok(json!({"defaultDir":target::default_dir()?,"fileName":target::name(app)}))
}

pub(super) fn begin(app:&V,b:&V)->Result<Job,Fail>{
    let mut jobs=JOBS.lock().map_err(|_|unavailable())?;
    jobs.retain(|j|!j.expired());
    let active=||jobs.iter().filter(|j|j.0.finished.get().is_none());
    if active().count()>=2||active().any(|j|app["id"]==j.0.app_id){
        return Err(fail(Code::CONFLICT,"내보내기가 진행 중입니다. 완료 후 다시 시도하세요."))
    }
    let (dir,temp,output)=target::prepare(app,b)?;
    let id=format!("exp_{}",crate::auth::random().map_err(|_|unavailable())?);
    let view=progress::initial(app,b,&id,&dir,&output);
    let job=Job(Arc::new(Entry{id,app_id:text(&app["id"]).to_owned(),dir,_temp:temp,
        output,view:Mutex::new(view),saving:AtomicBool::new(false),
        digest:OnceLock::new(),finished:OnceLock::new()}));
    if jobs.len()>=30{
        if let Some(i)=jobs.iter().position(|j|j.0.finished.get().is_some()){jobs.remove(i);}
    }
    jobs.push_back(job.clone());
    Ok(job)
}

pub(super) fn find(app:&V,id:&str)->Result<Job,Fail>{
    let jobs=JOBS.lock().map_err(|_|unavailable())?;
    jobs.iter().find(|j|j.0.id==id.trim()&&app["id"]==j.0.app_id&&!j.expired())
        .cloned().ok_or_else(||fail(Code::NOT_FOUND,"내보내기 작업을 찾을 수 없습니다."))
}

pub(crate) fn clear(){
    JOBS.lock().unwrap_or_else(|e|e.into_inner()).clear();
}

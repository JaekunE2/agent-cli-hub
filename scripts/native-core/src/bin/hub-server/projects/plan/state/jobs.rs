use super::*;
use tokio::sync::watch;

pub(super) static RUNS:Mutex<Vec<Arc<Job>>>=Mutex::new(Vec::new());
pub(in crate::projects::plan) struct Job{
    id:String,signature:String,pub(super) at:i64,pub(in crate::projects::plan) remote:bool,
    pub(in crate::projects::plan) stop:AtomicBool,pub(super) progress:Mutex<V>,
    pub(super) result:watch::Sender<Option<Reply>>
}
impl Job{
    pub(in crate::projects::plan) fn update(&self,name:&str,agent:&str,pct:u8,stage:&str)->Result<()>{
        if self.stop.load(Ordering::Relaxed){return Err(cancelled())}
        let mut v=self.progress.lock().map_err(|_|stale())?;
        *v=json!({"name":name,"agent":agent,"pct":pct,"stage":stage});
        Ok(())
    }
}
pub(super) fn reserve(id:&str,b:&V,remote:bool,sub:bool)->Result<(Arc<Job>,bool)>{
    let signature=crate::schedule::storage::digest(json!([sub,b]).to_string().as_bytes());
    let mut runs=RUNS.lock().map_err(|_|stale())?;
    if let Some(job)=runs.iter().find(|r|r.id==id){
        if job.remote==remote&&job.signature==signature{return Ok((job.clone(),false))}
        return Err(fail(StatusCode::CONFLICT,"이미 이 프로젝트의 계획을 만들고 있습니다."))
    }
    if runs.len()>=4{return Err(fail(StatusCode::TOO_MANY_REQUESTS,"다른 계획을 처리 중입니다."))}
    let job=Arc::new(Job{id:id.into(),signature,remote,at:crate::usage::millis(),stop:AtomicBool::new(false),
        progress:Mutex::new(json!({"agent":"","name":"","stage":"설계 준비 중","pct":8})),result:watch::channel(None).0});
    runs.push(job.clone());
    Ok((job,true))
}
pub(super) fn finish(job:&Arc<Job>,reply:Reply){
    if let Ok(mut runs)=RUNS.lock(){runs.retain(|r|!Arc::ptr_eq(job,r))}
    job.result.send_replace(Some(if job.stop.load(Ordering::Relaxed){cancelled()}else{reply}));
}
pub(super) fn cancel(id:&str,remote:bool)->Reply{
    let mut count=0;
    if let Ok(runs)=RUNS.lock(){
        for job in runs.iter().filter(|r|r.id==id&&r.remote==remote){
            if !job.stop.swap(true,Ordering::Relaxed){count+=1}
        }
    }
    ok(json!({"ok":true,"cancelled":count}))
}

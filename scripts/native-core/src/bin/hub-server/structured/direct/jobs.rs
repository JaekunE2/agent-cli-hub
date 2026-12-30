use super::*;
mod status;
pub(crate) use status::add_direct_status;
static JOBS:LazyLock<Mutex<HashMap<String,Arc<Call>>>>=LazyLock::new(Mutex::default);

pub struct Call {
    pub job:Arc<Job>,
    row:Mutex<V>,
    started:u64,
    pub(super) sockets:tokio::sync::Semaphore,
}

impl Call {
    pub fn running(&self)->bool {self.row.lock().is_ok_and(|v|v["status"]=="running")}
    pub fn view(&self)->Result<V> {
        let mut v=self.row.lock().map_err(|_|IO)?.clone();
        if v["status"]=="running" {v["reply"]=json!(self.job.reply()?)}
        Ok(v)
    }
}

pub fn marks(keys:&[String])->Result<Vec<(String,u64)>> {
    let jobs=JOBS.lock().map_err(|_|IO)?;
    let mut marks=vec![];
    for (id,c) in jobs.iter(){
        let row=c.row.lock().map_err(|_|IO)?;
        if row["status"]!="running" || row["id"]==""{continue}
        let sid=text(&row["sessionId"]);
        let target=|k:&String| k==sid || sid.is_empty() && k.strip_prefix("term:")==row["termId"].as_str();
        if keys.iter().any(target){marks.push((id.clone(),*c.job.changed.borrow()))}
    }
    marks.sort_unstable();
    Ok(marks)
}

pub(super) fn review_state(id:&str,status:&str) {
    if let Ok(c)=find(id) {
        if let Ok(mut row)=c.row.lock(){row["mainReview"]=json!(status)}
    }
}
pub fn find(id:&str)->Result<Arc<Call>> {
    JOBS.lock().map_err(|_|IO)?.get(id).cloned().ok_or((Code::NOT_FOUND,"직접 호출 작업을 찾을 수 없습니다."))
}
pub fn start(job:Arc<Job>,row:V)->Result<Arc<Call>> {
    let id=text(&row["jobId"]).to_owned();
    let t=now();
    let call=Arc::new(Call{job,row:Mutex::new(row),started:t,sockets:tokio::sync::Semaphore::const_new(4)});
    {
        let mut jobs=JOBS.lock().map_err(|_| IO)?;
        jobs.retain(|_,j|j.running() || t.saturating_sub(j.started)<900000);
        if jobs.values().filter(|j|j.running()).count()>=4 {return Err(CONFLICT)}
        if jobs.len()>=32 {
            let oldest=jobs.iter().filter(|(_,j)|!j.running()).min_by_key(|(_,j)|j.started);
            if let Some(id)=oldest.map(|(id,_)|id.clone()){jobs.remove(&id);}
        }
        jobs.insert(id.clone(),call.clone());
    }
    if let Err(e)=history::save(call.view()?,true){
        JOBS.lock().map_err(|_|IO)?.remove(&id);
        return Err(e)
    }
    Ok(call)
}

pub async fn run(h:Hub,c:&Call) {
    let mut stop=c.job.cancel();
    let mut shutdown=h.stop.subscribe();
    if let Ok(row)=c.view(){c.job.start_smart(&h,Some(row)).await}
    let cancel=bad("요청을 중단했습니다.");
    let result=if *stop.borrow() || *shutdown.borrow(){Err(cancel)}
    else if c.job.explicit_cli(){provider::call(&h,&c.job).await}
    else{tokio::select!{
        _=stop.changed()=>Err(cancel),
        _=shutdown.changed()=>Err(cancel),
        r=provider::call(&h,&c.job)=>r,
    }};
    let cancelled=*stop.borrow() || *shutdown.borrow();
    c.job.end_smart(cancelled,result.is_ok());
    let mut row=c.view().unwrap_or_default();
    if cancelled {row["cancelled"]=json!(true)}
    let err=cancelled.then_some(cancel).or(result.err());
    row["ms"]=json!(now().saturating_sub(c.started));
    row["status"]=json!(if err.is_some(){"error"}else{"done"});
    row["ok"]=json!(err.is_none());
    row["error"]=json!(err.map_or("",|e|e.1));
    if let Some(e)=err.filter(|_|c.job.explicit_cli() && !cancelled){row["code"]=json!(cli::failure::code(e.1))}
    let copy=row.clone();
    let saved=spawn_blocking(move||history::save(copy,false)).await;
    if !matches!(saved,Ok(Ok(()))){row["historyError"]=json!(IO.1)}
    let target=json!({"sessionId":row["sessionId"],"termId":row["termId"]});
    if let Ok(mut lock)=c.row.lock(){*lock=row}
    history::publish(&h,&target);
    crate::events::publish(&h.bus,"overview",&json!({}));
    c.job.changed.send_modify(|i|*i+=1);
}

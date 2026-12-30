use super::*;
fn stopping(h:&Hub)->bool{h.stopping.load(std::sync::atomic::Ordering::Relaxed)}
pub(crate) fn wake(h:Hub){
    static RUN:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
    tokio::spawn(async move{
        let _run=RUN.lock().await;
        let _=tokio::task::spawn_blocking(move||drain(h)).await;
    });
}
fn drain(h:Hub)->Result<(),String>{
    while !stopping(&h){
        let (job,state)={
            let _lock=GATE.blocking_lock();
            let c=config::load()?;
            if c.external{break}
            let mut q=Queue::load(&c)?;
            let Some(r)=q.rows.iter_mut().find(|r|r["binding"]==c.binding&&active(r))else{break};
            if r["cancelled"]==true{
                r["state"]=json!("cancelled");r["status"]=json!("중단됨");
                q.save()?;
                continue
            }
            r["state"]=json!("running");r["status"]=json!("원문 확인 중");
            let job=r.clone();
            q.save()?;
            (job,scan::list(&c,&Value::Null,false,&h.auth.token))
        };
        let plan=state.and_then(|s|model::generate(&h,&job,&s));
        let _lock=GATE.blocking_lock();
        let c=config::load()?;
        let mut q=Queue::load(&c)?;
        let r=q.rows.iter_mut().find(|r|r["binding"]==job["binding"]&&r["key"]==job["key"]).ok_or(STALE)?;
        if r["state"]!="running"{continue}
        if r["cancelled"]==true{
            r["state"]=json!("cancelled");r["status"]=json!("중단됨");
        }else if stopping(&h){break}
        else{
            let result=plan.and_then(|v|{
                if c.external||job["binding"]!=c.binding{return Err(REFRESH.into())}
                if v.is_null(){return Ok("이미 학습한 원문".to_string())}
                let saved=compile::run(&c,&v,&h.auth.token)?;
                Ok(saved["warning"].as_str().map(str::to_owned).unwrap_or_else(||format!("지식 문서 {}개 반영",saved["count"])))
            });
            r["state"]=json!(if result.is_ok(){"done"}else{"failed"});
            r["status"]=json!(result.unwrap_or_else(|e|e));
        }
        q.save()?;
    }
    Ok(())
}

use super::*;
pub(super) fn matches(t:&Term,row:&V)->bool{
    row["id"].as_str().and_then(|k|k.strip_prefix("schedule-"))
        .is_some_and(|run|t.meta["scheduleRunId"]==run)
}
pub(super) fn expired(t:&Term,row:&V)->bool{
    matches(t,row)&&now()>=t.meta["scheduleDeadline"].as_u64().unwrap_or(0)
}
pub(super) fn observe(t:&mut Term,row:&V,state:&str){
    if matches(t,row){
        let m=Arc::make_mut(&mut t.meta);
        m["scheduleReceipt"]=json!({"runId":m["scheduleRunId"],"at":t.write,"ok":state=="confirmed","state":state});
    }
}
pub(super) fn timeout(host:Host,t:&Term){
    let Some(at)=t.meta["scheduleDeadline"].as_u64()else{return};
    let (key,generation)=(t.id.clone(),t.generation);
    let mut refresh=t.changed.subscribe();
    tokio::spawn(async move{
        loop{
            let left=at.saturating_sub(now());
            tokio::select!{
                _=tokio::time::sleep(std::time::Duration::from_millis(left))=>{},
                changed=refresh.changed()=>if changed.is_err(){return}
            }
            let Ok(mut state)=host.state.lock()else{return};
            let Some(t)=state.terms.get_mut(&key).filter(|t|t.generation==generation)else{return};
            let Some(row)=items(t).first().filter(|row|matches(t,row))else{return};
            if expired(t,row){
                let row=list_mut(t).remove(0);
                view::remember(t,&row,"expired");
                t.changed.send_replace(());
                host.overview.send_replace(());
                return
            }
        }
    });
}


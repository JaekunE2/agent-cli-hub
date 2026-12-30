use super::*;
mod output;
pub(in crate::projects) use output::extract;
fn signature(t:&V)->String{
    let kv=view::pick(t,"id startedAt sessionId turnEndedAt turnStoppedAt lastInputAt lastOutputAt queuedChatCount needsInput startupBlock status exited turnAborted turnActive inputDraft");
    format!("{}:{}",t["projectTask"]["runId"],kv)
}
fn candidate(t:&V,ids:&HashMap<String,bool>)->bool{
    let Some(waiting)=ids.get(text(&t["projectTask"]["runId"]))else{return false};
    if t["dispatchPending"]==true||t["restoring"]==true||t["queuedChatCount"]!=0||
        t["hibernation"]==true||t["startupHandling"]==true||text(&t["sessionId"]).is_empty(){return false}
    if !t["exited"].is_null()||t["needsInput"]==true||!text(&t["startupBlock"]).is_empty(){return true}
    if *waiting&&t["status"]=="busy"{return true}
    let input=t["lastInputAt"].as_u64().unwrap_or(0);
    let started=t["startedAt"].as_u64().unwrap_or(0);
    // The host omits false flags in compact term snapshots.
    (t["turnActive"].is_null()||t["turnActive"]==false)&&
        t["inputDraft"]!=true&&text(&t["inputDraft"]).is_empty()&&t["status"]=="idle"&&
        input>0&&t["turnEndedAt"].as_u64().is_some_and(|v|v>=input.max(started))
}
mod cache;
pub(super) use cache::Cache;
pub(super) async fn check(h:&Hub,ids:&HashMap<String,bool>,last:&mut Cache,startup:bool){
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{*last=Cache::default();return};
    baseline::watch::updated(h,&terms);
    let mut next=Cache::default();
    let mut pending=vec![];
    for term in terms.into_iter().filter(|t|candidate(t,ids)){
        let key=signature(&term);
        if next.skip(&key,last){continue}
        let sid=text(&term["sessionId"]).to_owned();
        let auth=h.auth.clone();
        let value=spawn_blocking(move||(output::read(&term,&auth.token,true),term)).await;
        if let Ok((Some(v),t))=value{pending.push((key,t,v,sid))}
        else{next.later(key,&sid,last)}
    }
    if !pending.is_empty(){
        if let Ok((live,_))=h.host.display(&h.auth.token).await{
            for (key,t,v,sid) in pending{
                if !live.iter().any(|u|u["projectTask"]==t["projectTask"]&&candidate(u,ids)&&signature(u)==key){continue}
                let hub=h.clone();
                if let Ok(Ok(_))=spawn_blocking(move||apply::update(&hub,&t,&v,startup)).await{next.done(key);}
                else{next.later(key,&sid,last)}
            }
        }
    }
    *last=next;
}

#[test]
fn project_history_requires_an_ended_turn_and_no_pending_input(){
    let ids=HashMap::from([("run".into(),false)]);
    let mut row=json!({"projectTask":{"runId":"run"},"agent":"codex","sessionId":"s","status":"idle",
        "turnActive":false,"turnEndedAt":20,"lastInputAt":12,"startedAt":10,"queuedChatCount":0});
    assert!(candidate(&row,&ids));
    for k in ["dispatchPending","restoring","inputDraft","turnActive","startupHandling"]{
        row[k]=json!(true);
        assert!(!candidate(&row,&ids),"{k}");
        row[k]=json!(false);
    }
    row.as_object_mut().unwrap().remove("turnActive");
    assert!(candidate(&row,&ids));
    row["turnEndedAt"]=json!(11);
    assert!(!candidate(&row,&ids));
}

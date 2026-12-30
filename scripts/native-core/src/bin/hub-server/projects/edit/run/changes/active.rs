use super::*;
pub(in crate::projects) async fn before(v:&V,id:&str,input:&str){
    use tokio::time::{timeout,Duration};
    static POOL:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let Some(key)=key(v)else{return};
    let mut spec=view::pick(v,"projectId taskId termId sessionId startedAt");
    spec["requestId"]=json!(id);
    spec["prompt"]=json!(fingerprint(input));
    let Ok(permit)=POOL.try_acquire()else{return};
    let job=spawn_blocking(move||{let _permit=permit;capture(spec)});
    let Ok(Ok(Some(entry)))=timeout(Duration::from_millis(900),job).await else{return};
    if let Ok(mut jobs)=JOBS.lock(){
        jobs.retain(|_,v|now().saturating_sub(v.at)<6*3600*1000);
        if jobs.len()<128{jobs.insert(key,entry);}
    }
}
pub(in crate::projects) fn cancel(v:&V,id:&str){
    if let (Some(k),Ok(mut jobs))=(key(v),JOBS.lock()){
        if jobs.get(&k).is_some_and(|e|e.request==id){jobs.remove(&k);}
    }
}
pub(in crate::projects) fn finish<'a>(term:&V,answer:&V,lines:impl Iterator<Item=&'a [u8]>)->Option<V>{
    let key=key(term)?;
    let entry=JOBS.lock().ok()?.remove(&key)?;
    if entry.session!=term["sessionId"]||now().saturating_sub(entry.at)>=6*3600*1000{return None}
    let agent=text(&term["agent"]);
    let mut info=history::parse::Info::default();
    let user=lines.filter_map(|line|history::parse::row(agent,line,&mut info,false)).find(|m|m["role"]=="user")?;
    let stamp=|m:&V|chrono::DateTime::parse_from_rfc3339(text(&m["ts"])).ok().map(|d|d.timestamp_millis());
    if stamp(&user)?<entry.at as i64||stamp(&user)?>stamp(answer)?||entry.prompt!=fingerprint(text(&user["text"])){return None}
    let (before,after)=entry.capture.finish()?;
    Some(json!({"requestId":entry.request,"termId":term["id"],"sessionId":entry.session,
        "startedAt":term["startedAt"],"ts":answer["ts"],"digest":fingerprint(text(&answer["text"])),
        "before":before,"after":after}))
}

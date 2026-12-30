use super::*;
type List=((Stamp,Option<Stamp>),Vec<V>);
static WORKERS:LazyLock<Mutex<HashMap<Key,List>>>=LazyLock::new(Default::default);
pub(in crate::history) fn children(src:&Source)->Option<Vec<V>>{
    if src.agent!="agy"{return None}
    let base=src.path.ancestors().nth(5)?;
    if base.parent()!=Some(&src.root)||!local::directory(base).ok()?{return None}
    let key=(base.join("conversation_summaries.db"),src.id.clone());
    let sig=signature(&key.0)?;
    if let Some((old,rows))=WORKERS.lock().ok()?.get(&key){
        if *old==sig{return Some(rows.clone())}
    }
    let rows=read(&key.0,&key.1).ok()?;
    if signature(&key.0)?!=sig{return None}
    let mut cache=WORKERS.lock().ok()?;
    if cache.len()>=96{cache.clear()}
    cache.insert(key,(sig,rows.clone()));
    Some(rows)
}
fn read(file:&Path,id:&str)->rusqlite::Result<Vec<V>>{
    let db=open(file)?;
    let mut q=match db.prepare("SELECT conversation_id,substr(coalesce(nullif(title,''),agent_name),1,160),
        status,not_fully_idle,killed,last_modified_time FROM conversation_summaries
        WHERE parent_conversation_id=?1 AND conversation_id<>?1 LIMIT 100"){
        Ok(stmt)=>stmt,Err(_)=>return Ok(vec![])
    };
    let mut found=q.query([id])?;
    let mut out=vec![];
    while let Some(row)=found.next()?{
        let child:String=row.get(0)?;
        if !files::valid(&child){continue}
        let name=row.get::<_,String>(1).unwrap_or_else(|_|"Antigravity".into());
        let state=row.get::<_,String>(2).unwrap_or_default();
        let status=if row.get(4).unwrap_or(false){"stopped"}
            else if row.get(3).unwrap_or(false)||state.ends_with("_RUNNING"){"running"}
            else if state.ends_with("_IDLE"){"done"}else{continue};
        let at=row.get::<_,String>(5).ok().and_then(|s|chrono::DateTime::parse_from_rfc3339(&s).ok())
            .map_or(0,|d|d.timestamp_millis());
        out.push(json!({"id":format!("agy-child:{child}"),"agent":"agy","targetSessionId":child,
            "name":name,"tool":"invoke_subagent","status":status,"startedAt":at,
            "finishedAt":if status=="running"{None}else{Some(at)}}));
    }
    Ok(out)
}

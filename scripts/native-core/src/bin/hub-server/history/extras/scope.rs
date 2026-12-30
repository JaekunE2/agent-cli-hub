use super::*;
fn valid(k:&str)->bool{!k.is_empty()&&k.len()<=120&&k.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-".contains(&b))}
pub(super) fn read(q:&Params,rules:&policy::Policy,terms:&[V],path:&str,remote:bool)->Result<V>{
    let mut sid=param(q,"sessionId");
    let mut tid=param(q,"termId");
    if let Some(k)=sid.strip_prefix("term:"){
        if k.is_empty()||!tid.is_empty()&&tid!=k{return Err(INVALID)}
        tid=k;sid="";
    }
    if sid.is_empty()&&tid.is_empty()||!tid.is_empty()&&!valid(tid)||
        !sid.is_empty()&&!files::valid(sid)&&!gemini::valid(sid){return Err(INVALID)}
    let term=terms.iter().find(|t|if tid.is_empty(){t["sessionId"]==sid}else{t["id"]==tid});
    let started=param(q,"expectedStartedAt");
    if !started.is_empty()&&!term.is_some_and(|t|t["startedAt"].to_string()==started){return Err(STALE)}
    if !tid.is_empty()&&term.is_none(){return Err(MISSING)}
    if let Some(t)=term{
        let parent=text(&t["sessionId"]);
        if !sid.is_empty()&&parent!=sid{return Err(MISSING)}
        sid=parent;
        tid=text(&t["id"]);
    }
    if rules.hidden.contains(sid){return Err(MISSING)}
    let src=if files::valid(sid){catalog::lookup(sid)}else{None};
    if term.is_none()&&src.is_none()&&(!gemini::valid(sid)||catalog::lookup(sid).is_none()){return Err(MISSING)}
    let mut history=Activity::default();
    if let Some(src)=src{
        let handle=index::get(&src).ok_or(IO)?;
        let mut idx=handle.lock().map_err(|_|IO)?;
        idx.refresh(&src).ok_or(IO)?;
        if let Some(data)=idx.info.activity.as_deref(){
            if matches!(path,"/api/hooks/events"|"/api/session/traces"){history.tools=data.tools.clone()}
            else{history.tasks=data.tasks.clone()}
        }
        drop(idx);
        if src.agent=="agy"&&path.starts_with("/api/session/subagent"){
            children::agy::merge(&src,&mut history,term)
        }
    }
    if path=="/api/session/traces"{return Ok(crate::sessions::traces::collect(tid,sid,term,hooks::get(tid,sid,term,&history,false),remote))}
    if path=="/api/hooks/events"{
        return Ok(hooks::get(tid,sid,term,&history,remote))
    }
    let scope=format!("jobs:{remote}:{tid}:{}:{sid}",term.map_or(V::Null,|v|v["startedAt"].clone()));
    children::list_jobs(q,sid,history,term,terms,rules,&scope,path.ends_with("detail"),remote)
}

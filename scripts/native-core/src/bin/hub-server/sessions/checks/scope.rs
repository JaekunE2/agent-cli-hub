use super::*;
fn recognized(agent:&str,id:&str)->bool{
    matches!(agent,"codex"|"claude"|"agy"|"cursor")&&(8..=100).contains(&id.len())&&ident(id)
}
fn alias(t:&V)->Result<String>{
    let id=text(&t["id"]);
    let start=t["startedAt"].as_u64().filter(|n|*n>0).ok_or(STALE)?;
    if id.is_empty()||id.len()>16||!id.bytes().all(|b|b.is_ascii_digit()){return Err(MISSING)}
    Ok(format!("term:{id}@{start}"))
}
pub(super) fn resolve(key:&str,terms:&[V],generation:Option<&String>)->Result<(String,Option<String>)>{
    let terminal=key.strip_prefix("term:");
    let (agent,id,old)=if let Some(tid)=terminal{
        let t=terms.iter().find(|t|t["id"]==tid).ok_or(MISSING)?;
        let old=alias(t)?;
        if generation.is_none_or(|g|t["startedAt"].to_string()!=*g){return Err(STALE)}
        let agent=text(&t["agent"]);
        let id=text(&t["sessionId"]);
        if id.is_empty(){return Ok((old,None))}
        (agent,id,Some(old))
    }else{
        let (agent,id)=key.strip_prefix("session:").and_then(|k|k.split_once(':')).ok_or(MISSING)?;
        (agent,id,None)
    };
    if policy::read().ok_or(IO)?.hidden.contains(id){return Err(MISSING)}
    if !recognized(agent,id){return old.map(|v|(v,None)).ok_or(MISSING)}
    let mut links:Vec<_>=terms.iter().filter(|t|t["agent"]==agent&&t["sessionId"]==id).collect();
    if links.iter().any(|t|t["exited"].is_null()){links.retain(|t|t["exited"].is_null())}
    if let (Some(tid),Some(old))=(terminal,&old){
        if links.len()!=1||links[0]["id"]!=tid{return Ok((old.clone(),None))}
    }else if links.len()>1{return Err((Code::CONFLICT,"실행 중인 세션에서 여세요."))}
    let source=crate::history::catalog::current(id);
    if source.as_ref().is_some_and(|s|s.agent!=agent)||source.is_none()&&links.is_empty(){
        return Err(MISSING)
    }
    Ok((format!("session:{agent}:{id}"),links.first().map(|t|alias(t)).transpose()?))
}

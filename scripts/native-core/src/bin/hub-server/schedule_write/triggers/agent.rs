use super::*;
fn source<'a>(s:&V,terms:&'a [V])->Result<&'a V>{
    let id=&s["trigger"]["target"];
    let bad=invalid("완료를 감지할 세션을 확인하세요.");
    if id==&s["target"]["sessionId"]{return Err(bad)}
    let mut found=terms.iter().filter(|t|t["exited"].is_null()&&t["meta"]["sessionId"]==*id);
    let t=found.next().ok_or(bad)?;
    let m=&t["meta"];
    if found.next().is_some()||m["operator"]==true||!m["remoteRun"].is_null()||
        !m["hibernation"].is_null()||!t["pid"].is_u64()||!t["startedAt"].is_u64()||
        !matches!(m["agent"].as_str(),Some("codex"|"claude"|"agy")){return Err(bad)}
    Ok(t)
}
fn identity(t:&V)->V{
    let m=&t["meta"];
    json!([t["id"],t["pid"],t["startedAt"],m["agent"],m["sessionId"],
        m["accountId"].as_str().or_else(||m["account"]["id"].as_str()).unwrap_or("default"),m["cwd"]])
}
pub fn bind(s:&mut V,terms:&[V])->Result<()>{
    s["eventSource"]=identity(source(s,terms)?);
    Ok(())
}
pub fn values(s:&V,terms:&[V],initial:bool)->Result<Vec<String>>{
    let t=source(s,terms)?;
    if identity(t)!=s["eventSource"]{return Err(invalid("감시 세션이 변경되었습니다."))}
    let m=&t["meta"];
    let at=m["turnEndedAt"].as_u64().unwrap_or(0);
    if at==0||m["turnAborted"]==true||m["turnStoppedAt"].as_u64().is_some_and(|n|n>=at){
        return Ok(vec![])
    }
    if !initial&&(m["needsInput"]==true||!m["startupBlock"].is_null()||
        matches!(m["status"].as_str(),Some("busy"|"waiting"))){return Ok(vec![])}
    Ok(vec![at.to_string()])
}
pub fn verify(s:&V,terms:&[V],result:&V)->Result<()>{
    let current=values(s,terms,false)?;
    if current.is_empty()||result["eventData"]["entries"]!=json!(current){return Err(CONFLICT)}
    Ok(())
}

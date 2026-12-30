use super::*;
pub(super) fn set(t:&mut V,b:&V,now:u64)->Result<()>{
    t["heartbeatAt"]=now.into();
    if let Some(pid)=b.get("childPid"){
        let n=pid.as_u64().filter(|p|(1..=u32::MAX as u64).contains(p)).ok_or(INVALID)?;
        if !t["childPid"].is_null()&&t["childPid"]!=n{return Err(STALE)}
        t["childPid"]=n.into();
        if t["startedAt"].is_null(){t["startedAt"]=now.into()}
    }
    if let Some(value)=b.get("detached"){t["detachedJob"]=value.as_bool().ok_or(INVALID)?.into()}
    if let Some(job)=b.get("remoteJob"){
        let pid=job["pid"].as_u64().or_else(||text(&job["pid"]).parse().ok()).filter(|v|*v>0).ok_or(INVALID)?;
        let d=text(&job["dir"]);
        if text(&t["gpu"]).starts_with("local:")||d.is_empty()||!registry::validate::dir(d)||
            !d.bytes().all(|c|c.is_ascii_alphanumeric()||b"._/-".contains(&c)){return Err(INVALID)}
        if !t["remoteJob"].is_null()&&(t["remoteJob"]["pid"]!=pid||t["remoteJob"]["dir"]!=d){return Err(STALE)}
        t["remoteJob"]=json!({"pid":pid,"dir":d,"state":"run"});
        if t["startedAt"].is_null(){t["startedAt"]=now.into()}
        t["phase"]="running".into();
    }
    match text(&b["phase"]){
        ""=>{},
        "launching" if t["remoteJob"].is_null()=>t["phase"]="launching".into(),
        "fetching" if t["remoteJob"].is_object()&&b["processExit"].is_i64()=>{
            t["phase"]="fetching".into();
            t["remoteJob"]["state"]="exit".into();
            t["remoteJob"]["exitCode"]=b["processExit"].clone();
            t["exitCode"]=b["processExit"].clone();
        }
        _=>return Err(INVALID)
    }
    Ok(())
}

use super::*;
pub(super) fn request(t:&V,s:&V)->Result<V>{
    if t["status"]!="released"{return Err(STALE)}
    if t["fetchStatus"]=="ok"{return Ok(json!({"ok":true,"complete":true}))}
    if t["fetchStatus"]!="failed"||t["transfer"]["onHub"]!=true||
        t["retainUntil"].as_u64().is_some_and(|at|at<=now())||rows(&t["transfer"]["dirs"]).is_empty(){return Err(STALE)}
    let result=finish(t,s,t["exitCode"].as_i64().unwrap_or(1))?;
    if result["fetchStatus"]!="ok"{return Err((Code::BAD_GATEWAY,"결과 회수 실패. 기존 파일 및 접속 상태를 확인하세요."))}
    Ok(json!({"ok":true,"complete":true}))
}
pub(super) fn finish(prev:&V,s:&V,code:i64)->Result<V>{
    let id=text(&prev["id"]);
    let mut plan=prev["transfer"].clone();
    if !plan.is_object(){return Err(STALE)}
    plan["id"]=id.into();
    let fetch=!rows(&plan["dirs"]).is_empty();
    update(id,|t|{
        if t["status"]!=prev["status"]||t["phase"]!=prev["phase"]||t["fetchStatus"]!=prev["fetchStatus"]||
            t["transfer"]!=prev["transfer"]||target(t)?!=*s{return Err(STALE)}
        t["phase"]="fetching".into();t["exitCode"]=code.into();
        t["remoteJob"]["state"]="exit".into();
        if fetch{t["fetchStatus"]="fetching".into()}
        Ok(())
    })?;
    let failed=fetch&&transfer::retrieve(s,&plan).is_err();
    let clean=if plan["temporary"]!=true{"unmanaged"}else if failed{"retained"}else{
        let b=json!({"id":id,"node":plan["node"],"work":plan["workdir"]});
        if rpc::call(s,rpc::CLEAN,&b,None).is_ok(){"cleaned"}else{"cleanupFailed"}
    };
    let t=update(id,|t|{
        if t["phase"]!="fetching"{return Err(STALE)}
        t["status"]="released".into();t["endedAt"]=now().into();
        t["cleanupStatus"]=clean.into();
        t["phase"]=if failed{"fetchFailed"}else if code==0{"completed"}else{"failed"}.into();
        if fetch{t["fetchStatus"]=if failed{"failed"}else{"ok"}.into()}
        if failed{t["retainUntil"]=(now()+86400000).into()}
        Ok(())
    })?;
    observe::signal();
    Ok(t)
}

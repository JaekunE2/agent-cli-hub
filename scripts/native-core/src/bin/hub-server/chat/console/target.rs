use super::*;
pub(super) fn stale()->Reply{
    fail("SESSION_CHANGED","허브에 등록된 콘솔의 프로세스와 세션을 확인하지 못했습니다. 원래 터미널을 다시 선택하세요.")
}
fn number(v:&V)->Option<u64>{
    v.as_u64().or_else(||v.as_str()?.parse().ok()).filter(|n|*n>0)
}
pub(crate) fn eligible(t:&V)->bool{
    t["exited"].is_null()&&t["operator"]!=true&&!t["appId"].is_string()&&
        matches!(t["agent"].as_str(),Some("codex"|"claude"|"agy"|"cursor"))&&
        t["hibernation"]!=true&&t["restoring"]!=true&&t["research"]!=true&&
        !t["projectTask"].is_object()&&t["projectMerge"]!=true&&t["appSession"]!=true&&
        t["sessionId"].as_str().is_some_and(crate::history::files::valid)&&
        t["pid"].as_u64().is_some_and(|n|n>0&&n<u32::MAX as u64)
}
pub(super) async fn owner(h:&Hub,b:&V,scoped:bool)->Result<V,Reply>{
    let pid=number(&b["pid"]).filter(|n|*n<u32::MAX as u64).ok_or_else(stale)?;
    if b.get("expectedWindowId").is_some()||b.get("id").is_some(){return Err(stale())}
    let (rows,_)=h.host.display(&h.auth.token).await.map_err(|_|stale())?;
    let mut found=rows.into_iter().filter(|t|t["pid"]==pid&&t["exited"].is_null());
    let t=found.next().ok_or_else(stale)?;
    let sid=t["sessionId"].as_str().filter(|s|crate::history::files::valid(s)).ok_or_else(stale)?;
    if found.next().is_some()||!eligible(&t){return Err(stale())}
    if scoped||["expectedSessionId","expectedConsolePid","expectedStartedAt"].iter().any(|key|b.get(key).is_some()){
        if number(&b["expectedConsolePid"])!=Some(pid)||b["expectedSessionId"]!=sid||
            number(&b["expectedStartedAt"])!=t["startedAt"].as_u64(){return Err(stale())}
    }
    let id=sid.to_owned();
    if !tokio::task::spawn_blocking(move||crate::history::policy::read().is_some_and(|p|!p.hidden.contains(&id)))
        .await.unwrap_or(false){return Err(stale())}
    Ok(t)
}
pub(in crate::chat) async fn bind(h:&Hub,mut b:V)->Result<V,Reply>{
    let t=owner(h,&b,true).await?;
    let body=b.as_object_mut().ok_or_else(stale)?;
    body.remove("pid");
    body.remove("expectedConsolePid");
    b["id"]=t["id"].clone();
    b["expectedStartedAt"]=t["startedAt"].clone();
    Ok(b)
}

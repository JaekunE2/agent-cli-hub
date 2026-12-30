use super::*;
mod cards;
fn update(p:&mut V)->Result<()>{
    p["revision"]=json!(p["revision"].as_u64().unwrap_or(0).checked_add(1).ok_or_else(stale)?);
    p["updatedAt"]=json!((crate::usage::millis() as u64).max(p["updatedAt"].as_u64().unwrap_or(0).saturating_add(1)));
    Ok(())
}
pub(super) fn append(p:&mut V,t:&mut V,tasks:Vec<V>)->Result<snapshot::Staged>{
    if p["pausedAt"].as_u64().unwrap_or(0)>0||t["decisionVersion"]!=approved::decision(p){return Err(stale())}
    let v=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]).unwrap_or(&V::Null);
    let (cwd,commit)=build::version::locate(p,v,true)?;
    if !commit.is_empty(){
        let original=&t["blueprint"]["files"];
        if original["commit"]!=commit||original["cwd"]!=cwd||!t["versionProposal"].is_string(){return Err(stale())}
    }else{
        t["approvedFiles"]=approved::record(&cwd,&t["blueprint"],&tasks).ok_or_else(||
            fail(StatusCode::CONFLICT,"계획을 작성한 브랜치 또는 담당 파일이 변경됐습니다. 다시 요청하세요."))?;
    }
    let stage=if t["versionProposal"].is_string(){
        if tasks.iter().any(|r|r["planTarget"].is_object()){return Err(stale())}
        let b=json!({"snapshotVersion":t["versionProposal"],"sourceVersion":t["version"],
            "openWorkspace":true,"versionGoal":t["prompt"]});
        let stage=snapshot::prepare(p,&b)?;
        t["targetVersion"]=t["versionProposal"].clone();
        stage
    }else{snapshot::Staged::default()};
    cards::add(p,t,tasks)?;
    update(p)?;
    Ok(stage)
}
pub(super) fn retry(p:&mut V,t:&mut V,b:&V)->Result<()>{
    if t["state"]!="delegated"||b["revision"]!=p["revision"]||p["pausedAt"].as_u64().unwrap_or(0)>0{return Err(stale())}
    let mut changed=false;
    for r in p["tasks"].as_array_mut().ok_or_else(stale)?{
        if r["stage"]=="planned"&&r["leaderTurnId"]==t["id"]&&r["launchBlock"].is_object()&&
            r["nativeLaunch"].is_null()&&r["lastRun"].is_null()&&rows(&t["taskIds"]).contains(&r["id"]){
            r.as_object_mut().ok_or_else(stale)?.remove("launchBlock");
            changed=true
        }
    }
    if !changed{return Err(stale())}
    t.as_object_mut().ok_or_else(bad)?.remove("dispatchError");
    update(p)
}

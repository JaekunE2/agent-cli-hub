use super::*;
pub(in crate::projects) async fn save(h:Hub,b:V)->Reply{
    tokio::task::spawn_blocking(move||run(h,b)).await.unwrap_or_else(|_|Err(io())).unwrap_or_else(|e|e)
}
fn run(h:Hub,b:V)->Result<Reply>{
    let id=text(&b["id"]);
    let mut tx=leader::atomic::Project::read(id)?;
    let p=&mut tx.p;
    if !b["revision"].is_u64()||p["revision"]!=b["revision"]||p["archivedAt"].as_u64().unwrap_or(0)>0||
        rows(&p["tasks"]).iter().any(|t|t["nativeLaunch"].is_object()){return Err(stale())}
    if b.get("restoreVersion").is_some()&&["snapshotVersion","plannedTasks","sourceFileRun","sourceVersion"].iter()
        .any(|k|b.get(*k).is_some())||b.get("versionGoal").is_some_and(|v|
            !v.is_string()||text(v).encode_utf16().count()>6000){return Err(invalid())}
    let stage=if let Some(num)=b.get("finalizeVersion"){
        if b.get("snapshotVersion").is_some()||b.get("restoreVersion").is_some()||b.get("plannedTasks").is_some(){return Err(invalid())}
        if !finalize::apply(p,&b)?{return Ok(ok(json!({"project":existing(id),"autoStarted":[]})))}
        tx.result=Some(results::record(p,&b,text(num),text(num),&h.auth.token)?);
        Staged::default()
    }else{
        let stage=prepare(p,&b)?;
        if b.get("restoreVersion").is_none()&&b.get("plannedTasks").is_none()&&b["openWorkspace"]!=true{
            tx.result=Some(results::record(p,&b,text(&b["snapshotVersion"]),text(&b["sourceVersion"]),&h.auth.token)?);
        }
        stage
    };
    if let Some(raw)=b.get("plannedTasks"){
        let tasks=raw.as_array().filter(|a|!a.is_empty()).ok_or_else(invalid)?;
        let src=json!([{"id":id,"cwd":p["cwd"],"name":p["name"],"tasks":tasks}]);
        let safe=portable::clean(&src,0).map_err(|_|invalid())?;
        for row in rows(&safe["projects"][0]["tasks"]){
            let mut t=row.clone();
            t["version"]=b["snapshotVersion"].clone();
            t["stage"]=json!("planned");
            t["autoExclude"]=json!(true);
            p["tasks"].as_array_mut().ok_or_else(invalid)?.push(t)
        }
    }
    p["revision"]=json!(b["revision"].as_u64().and_then(|v|v.checked_add(1)).ok_or_else(stale)?);
    p["updatedAt"]=json!(crate::usage::millis());
    tx.save(&h,None,false)?;
    stage.persist();
    let value=existing(id).ok_or_else(stale)?;
    Ok(ok(json!({"project":value,"autoStarted":[]})))
}

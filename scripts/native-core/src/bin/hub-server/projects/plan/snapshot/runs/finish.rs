use super::*;
pub(in crate::projects) fn fetch(path:&str,b:&V)->Result<Pending>{
    let mut pending=vec![];
    if path!="/api/projects"||!b["id"].is_string()||!rows(&b["tasks"]).iter().any(|t|t["stage"]=="done"){
        return Ok(pending)
    }
    let p=leader::atomic::Project::read(text(&b["id"]))?.p;
    if p["revision"]!=b["revision"]{return Err(stale())}
    let finished=rows(&b["tasks"]).iter().filter(|t|t["stage"]=="done").map(|t|text(&t["id"])).collect::<HashSet<_>>();
    for t in rows(&p["tasks"]).iter().filter(|t|t["stage"]!="done"&&finished.contains(text(&t["id"]))){
        let id=text(&t["lastRun"]["fileRunId"]);
        if id.is_empty(){continue}
        let run=rows(&p["fileRuns"]).iter().find(|r|r["id"]==id&&r["taskId"]==t["id"]&&r["startedAt"].is_number()).ok_or_else(stale)?;
        if run["finishedAt"].is_number(){continue}
        let ver=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]).unwrap_or(&V::Null);
        let cwd=if !text(&ver["snapshotId"]).is_empty(){text(&ver["workspace"])}
            else if !text(&t["worktreePath"]).is_empty(){text(&t["worktreePath"])}else{text(&p["cwd"])};
        if run["cwd"]!=cwd||!paths::key(id){return Err(stale())}
        let (start,_)=run_folder(&root()?,&p,&json!({"id":id,"phase":"start"}))?;
        if !files::directory(Path::new(&start)).map_err(|_|io())?{return Err(stale())}
        let dir=files::absolute(cwd).map_err(|_|invalid())?;
        pending.push((id.into(),capture(&p,id,&dir,"finish")?));
    }
    Ok(pending)
}
pub(in crate::projects) fn complete(row:&mut V,pending:&Pending)->Option<()>{
    for (id,_) in pending{
        let run=row["fileRuns"].as_array_mut()?.iter_mut().find(|r|r["id"]==*id&&r["finishedAt"].is_null())?;
        run["finishedAt"]=json!(crate::usage::millis());
        run.as_object_mut()?.remove("error");
    }
    Some(())
}

use super::*;
fn enabled(p:&V,t:&V)->bool{
    (p["autopilot"]==true||!text(&t["leaderTurnId"]).is_empty())&&t["autoExclude"]!=true&&t["reviewPaused"]!=true
}
pub(super) fn ready(p:&V,t:&V)->bool{
    enabled(p,t)&&t["stage"]=="review"&&text(&t["reviewStatus"]).is_empty()&&
        t["lastRun"]["endedAt"].is_number()&&!text(&t["lastOutput"]).is_empty()&&auto::deps::ready(p,t)
}
pub(super) fn begin(h:&Hub,b:&V)->std::result::Result<Option<Job>,Reply>{
    let _guard=sessions::WRITE.write().map_err(|_|deny(IO))?;
    let (file,mut d)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&d,b).map_err(deny)?;
    let p=&mut d["projects"][i];
    let t=&p["tasks"][j];
    if t["reviewStatus"]=="reviewing"&&t["reviewRun"]["native"]==true{
        return Err(ok(json!({"ok":true,"queued":true,"alreadyRunning":true})))
    }
    if b["force"]!=true&&!ready(p,t){return Ok(None)}
    if ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)!=0)||
        t["stage"]!="review"||!auto::deps::ready(p,t)||t["nativeLaunch"].is_object()||
        t["lastRun"].is_object()&&t["lastRun"]["endedAt"].is_null()||
        rows(&p["tasks"]).iter().any(|q|q["reviewStatus"]=="reviewing"){
        return Err(conflict("진행 중인 검토와 선행 작업을 먼저 확인하세요."))
    }
    if b["retryMerge"]==true||text(&t["reviewStatus"]).starts_with("merge-"){
        return Err(conflict("병합 상태와 변경 내역을 Git에서 확인하세요."))
    }
    let id=crate::schedule_write::new_uuid().map_err(|_|deny(IO))?;
    let who=json!({"projectId":p["id"],"taskId":t["id"],"reviewId":id});
    let t=&mut p["tasks"][j];
    t["reviewRun"]=json!({"id":id,"native":true,"started":true,"startedAt":now()});
    t["reviewNote"]=json!("검토 자료 확인 중");
    t["reviewStatus"]=json!("reviewing");
    t["reviewPaused"]=json!(false);
    append(t,"review",false);
    let job=Job{who,p:p.clone(),j,force:b["force"]==true};
    record::save(h,file,d,i).map_err(deny)?;
    Ok(Some(job))
}

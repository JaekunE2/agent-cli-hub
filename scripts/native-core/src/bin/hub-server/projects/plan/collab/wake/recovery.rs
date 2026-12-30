use super::*;
mod exit;
#[cfg(test)] mod tests;
pub(in crate::projects::plan::collab) fn reserve(c:&mut Room,out:&mut V)->Result<bool>{
    let team=&c.b["team"];
    let Some(since)=team["recoverySince"].as_u64().filter(|n|*n>0&&*n<=c.at)else{return Ok(false)};
    if c.p["autopilot"]!=true||["pausedAt","archivedAt"].iter().any(|k|c.p[*k].as_u64().unwrap_or(0)>0){return Ok(false)}
    if !team["attempts"].is_null()&&!team["attempts"].is_object(){return Err(storage())}
    for t in rows(&c.p["tasks"]){
        let Some(row)=exit::crashed(c,t,since)else{continue};
        let key=key(&row);
        if !team["attempts"][&key].is_null(){continue}
        if c.at.saturating_sub(t["lastRun"]["crashAt"].as_u64().unwrap_or(0))<90000{
            out["wait"]=json!(true);
            continue
        }
        let mut entry=row;
        entry["since"]=json!(since);
        entry["at"]=json!(c.at);
        entry["key"]=json!(key);
        entry["runId"]=t["lastRun"]["runId"].clone();
        entry["attemptId"]=json!(uid()?);
        c.b["team"]["attempts"][&key]=entry.clone();
        out["recovery"]=json!({"projectId":c.p["id"],"taskId":t["id"],"retry":true,"_recover":entry});
        return Ok(true)
    }
    Ok(false)
}
pub(in crate::projects::plan::collab) async fn run(h:&Hub,id:&str,b:&V){
    let task=&b["taskId"];
    let tag=format!("recovery-{}-{}",text(task),text(&b["_recover"]["termId"]));
    let mut review=json!({"id":tag,"taskId":task,"title":"비정상 종료 복구"});
    if crate::projects::edit::run::recover_team(h,b).await{
        review["addEvidence"]=json!({"summary":"원래 세션에 복구 지시를 전달했습니다.",
            "fromSessionId":b["_recover"]["sessionId"]});
    }else{
        review["status"]=json!("escalated");
        review["addIssue"]=json!({"summary":"실행 상태와 기존 세션을 확인하세요. 자동 복구를 중지했습니다."});
    }
    let _=room::request(h,id,"POST",&["reviews"],review,false).await;
}

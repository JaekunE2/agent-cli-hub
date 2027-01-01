use super::*;
use crate::schedule::storage::digest;
pub(super) fn fingerprint(body:&V)->V{
    json!(digest(text(body).replace("\r\n","\n").trim().as_bytes()))
}
fn scope(p:&V,t:&V)->V{
    let project=view::pick(p,"cwd name goal decisions agent account model effort serviceTier autoModel worktreeIsolation");
    let task=view::pick(t,"id title detail agent role account model effort serviceTier version worktreePath parentId");
    let data=json!([project,task,t["checks"],t["after"],t["writePaths"]]);
    json!(digest(data.to_string().as_bytes()))
}
pub(in crate::projects::edit::run) fn stamp(r:&mut V,p:&V,t:&V,spec:&V){
    r["promptDigest"]=fingerprint(&spec["projectPrompt"]);
    r["resumeScope"]=scope(p,t)
}
pub(in crate::projects::edit::run) fn record(t:&mut V,term:&V){
    let r=&mut t["lastRun"];
    if r["promptDigest"].is_string()&&term["exited"].as_u64().is_some_and(|n|!matches!(n,0|130|137|143|3221225786))&&
        term["turnAborted"]!=true&&term["turnStoppedAt"].as_u64().unwrap_or(0)==0{
        r["crashAt"]=json!(now());
    }
}
pub(in crate::projects::edit::run) fn prompt(data:&V,p:&V,t:&V,b:&V,terms:&[V],token:&str)->Output{
    if let Some(s)=b["_extra"].as_str().filter(|_|b["_improvement"].is_string()){
        let mut draft=t.clone();
        draft["detail"]=json!(format!("{}\n[추가 지시] {s}",text(&t["detail"])));
        return super::super::super::prompt::make(p,&draft,token,None)
    }
    if !b["_recover"].is_object(){
        let initial=b["_automatic"]==true&&!t["apiExecution"].is_object()&&!t["lastRun"].is_object();
        return super::super::super::prompt::make(p,t,token,initial.then_some(data))
    }
    let entry=&b["_recover"];
    let r=&t["lastRun"];
    let sid=&t["lastSessionId"];
    if !allowed(b)||p["autopilot"]!=true||t["reviewPaused"]!=true||t["reviewStatus"]!="error"||
        t["autoExclude"]==true||!t["scopeAlert"].is_null()||t["apiExecution"].is_object()||
        t["launchBlock"].is_object()||r["runId"]!=entry["runId"]||*sid!=entry["sessionId"]||
        r["resumeScope"]!=scope(p,t)||terms.iter().any(|v|v["exited"].is_null()&&v["sessionId"]==*sid){
        return Err(deny(STALE))
    }
    let term=terms.iter().find(|v|v["id"]==entry["termId"]&&v["startedAt"]==entry["startedAt"]&&
        v["sessionId"]==*sid&&v["lastInputAt"]==entry["lastInputAt"]).ok_or_else(||deny(STALE))?;
    transcript::matches(p,t,term).ok_or_else(||deny(STALE))?;
    Ok(json!("[Hub 자동 복구] 이전 실행이 종료됐습니다. 작업 기록을 확인한 뒤 원래 카드의 미완료 범위만 이어 가세요. 불확실하면 중단하고 보고하세요."))
}

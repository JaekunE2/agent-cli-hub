use super::*;
mod jobs;
use jobs::RUNS;
pub(super) async fn request(h:Hub,path:&str,b:V,remote:bool)->Reply{
    if !b.is_object(){return bad()}
    let id=b["projectId"].as_str().filter(|s|!s.is_empty()).unwrap_or(text(&b["name"])).trim();
    if id.is_empty()||id.encode_utf16().count()>120{return bad()}
    let sub=match path{
        "/api/projects/plan/cancel"=>return jobs::cancel(id,remote),
        "/api/projects/subtasks"=>true,
        "/api/projects/plan"=>false,
        _=>return deny()
    };
    let Some(work_guard)=crate::activity::begin(&h,"계획·버전 작업")else{return cancelled()};
    let (job,start)=match jobs::reserve(id,&b,remote,sub){
        Ok(v)=>v,Err(e)=>return e
    };
    let mut wait=job.result.subscribe();
    if start{
        tokio::spawn(async move{
            let _lease=work_guard;
            let copy=job.clone();
            let result=tokio::spawn(async move{planner::run(h,b,copy,sub).await}).await
                .unwrap_or_else(|_|fail(StatusCode::BAD_GATEWAY,"작업 계획 처리를 완료하지 못했습니다."));
            jobs::finish(&job,result);
        });
    }
    let result=wait.wait_for(Option::is_some).await.ok().and_then(|v|v.clone());
    result.unwrap_or_else(cancelled)
}
pub(super) fn status(remote:bool)->Reply{
    let mut state=json!({"active":false,"agent":"","name":"","stage":"","pct":0,"elapsedMs":0,"logs":[],
        "executionTargets":true,"reviewChanges":true,"newVersionPlan":true,"sourceVersionPlan":true,
        "cursorPlan":crate::store::link::resolve("cursor",json!([])).is_ok_and(|v|rows(&v["args"]).is_empty())});
    if let Ok(runs)=RUNS.lock(){
        if let Some(job)=runs.iter().rev().find(|j|j.remote==remote){
            state["active"]=json!(true);
            state["elapsedMs"]=json!(crate::usage::millis().saturating_sub(job.at));
            if let Ok(s)=job.progress.lock(){
                for k in ["agent","stage","pct"]{state[k]=s[k].clone()}
                if !remote{state["name"]=s["name"].clone()}
            }
        }
    }
    ok(state)
}
pub(super) use jobs::Job as Active;

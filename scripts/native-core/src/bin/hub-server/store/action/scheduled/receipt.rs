use super::*;
pub(crate) fn status(r:&V)->Option<V>{
    let t=&r["targetSnapshot"];
    let app=t["appId"].as_str()?;
    let action=t["actionId"].as_str()?;
    let id=r["id"].as_str()?;
    if app.trim().is_empty()||action.trim().is_empty()||id.trim().is_empty(){return None}
    let (_,db)=disk::snapshot("app-runs.json").ok()?;
    let mut all=rows(&db[app]).iter().filter(|a|a["runId"]==id);
    let found=all.next()?;
    if all.next().is_some()||found["appId"]!=app||found["actionId"]!=action||found["scheduled"]!=true{return None}
    Some(match text(&found["status"]){
        "running"=>json!({"status":"running"}),
        "ok"=>json!({"status":"succeeded","appOutput":found["appOutput"]}),
        "cancelled" if found["reason"]=="TIMEOUT"=>json!({"status":"failed","reason":"TIMEOUT"}),
        "cancelled"=>json!({"status":"cancelled","reason":"USER_ABORTED"}),
        "error"=>json!({"status":"failed","reason":"APP_FAILED",
            "errorSummary":crate::store::runs::scheduled_failure(found)}),
        _=>return None
    })
}


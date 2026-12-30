use super::*;
pub(super) fn scope(p:&V,t:&V)->String{
    let fields=json!([p["cwd"],t["title"],t["detail"],t["checks"],t["writePaths"],t["version"],
        t["after"],t["prerequisites"],t["apiExecution"],t["lastRun"]["apiAttemptId"]]);
    crate::schedule::storage::digest(fields.to_string().as_bytes())
}
pub(super) fn active(p:&V,t:&V)->bool{
    running(p,t)&&t["reviewStatus"]=="awaiting-input"&&t["lastRun"]["apiState"]=="waiting"
}
pub(super) fn running(p:&V,t:&V)->bool{
    t["stage"]=="doing"&&t["reviewPaused"]!=true&&t["lastRun"]["endedAt"].is_null()&&
        ["pausedAt","archivedAt"].into_iter().all(|k|p[k].as_u64().unwrap_or(0)==0)
}
fn priority(t:&V)->(u64,&str){
    let v=rows(&t["timeline"]).last().filter(|r|r["phase"]=="reply-queued");
    (v.and_then(|r|r["at"].as_u64()).unwrap_or(u64::MAX),text(&t["id"]))
}
pub(super) fn free(p:&V,t:&V)->bool{
    let limit=p["maxConcurrent"].as_u64().unwrap_or(2).clamp(1,6) as usize;
    rows(&p["tasks"]).iter().filter(|r|r["id"]!=t["id"]&&(r["nativeLaunch"].is_object()||
        r["stage"]=="doing"&&r["reviewPaused"]!=true&&(r["autoExclude"]!=true||r["lastRun"].is_object())&&
        (r["reviewStatus"]!="awaiting-input"||r["lastRun"]["apiState"]=="started"||
            priority(r).0!=u64::MAX&&priority(r)<priority(t)))).count()<limit
}

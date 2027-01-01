use super::*;
fn phase(t:&V,p:&V,done:&HashSet<String>,parents:&HashSet<String>)->&'static str{
    match text(&t["stage"]){
        "done"=>"done",
        _ if t["reviewPaused"]==true||t["launchBlock"].is_object()=>"paused",
        _ if t["reviewStatus"]=="awaiting-input"=>"awaiting-input",
        _ if t["reviewStatus"]=="retry-queued"=>"retry-queued",
        "review" if t["reviewRun"]["retryAt"].as_u64().unwrap_or(0)>now()=>"backoff",
        "review" if t["reviewRun"]["started"]==true=>"review",
        "review"=>"review-queued",
        "merge" if t["reviewStatus"]=="merge-session"=>"merge-session",
        "merge" if t["reviewStatus"]=="merge-integrating"=>"merge-integrating",
        "merge"=>"merge-pending",
        "doing" if t["retryCount"].as_u64().unwrap_or(0)>0=>"repair",
        "doing"=>"starting",
        _ if t["autoExclude"]==true||(p["autopilot"]!=true&&t["leaderTurnId"].is_null())=>"planned",
        _=>{
            let deps=t.get("prerequisites").unwrap_or(&t["after"]);
            if rows(deps).iter().any(|d|!done.contains(text(d))){"dependency"}
            else if parents.contains(text(&t["id"])){"children"}else{"ready"}
        }
    }
}
pub(super) fn update(tasks:&mut [V],prior:&HashMap<&str,&V>,p:&V){
    let done=tasks.iter().filter(|t|t["stage"]=="done").map(|t|text(&t["id"]).to_owned()).collect();
    let parents=tasks.iter().filter(|t|t["autoExclude"]!=true&&t["stage"]!="done")
        .map(|t|text(&t["parentId"]).to_owned()).collect();
    for t in tasks{
        let prev=prior.get(text(&t["id"]));
        if prev.is_none()&&t["stage"]=="done"||prev.is_some_and(|q|q["stage"]==t["stage"]&&t["stage"]!="planned"){continue}
        let phase=phase(t,p,&done,&parents);
        append(t,phase,false);
        handoff::plan(t,matches!(phase,"dependency"|"children"|"ready"));
    }
}
pub(in crate::projects::edit) fn append(t:&mut V,phase:&str,repeat:bool){
        let list=rows(&t["timeline"]);
        if !repeat&&list.last().is_some_and(|last|last["phase"]==phase){return}
        let mut v=list[list.len().saturating_sub(79)..].to_vec();
        let at=list.last().and_then(|r|r["at"].as_u64()).unwrap_or(0).max(now());
        let mut item=json!({"phase":phase,"at":at});
        let agent=match phase{"writing"=>&t["lastRun"]["agent"],"review"=>&t["reviewExecution"]["agent"],_=>&V::Null};
        if agent.is_string(){item["agent"]=agent.clone()}
        v.push(item);
        t["timeline"]=V::Array(v);
}

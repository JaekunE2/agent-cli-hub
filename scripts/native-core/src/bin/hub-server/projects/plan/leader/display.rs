use super::*;
mod receipt;
mod status;
pub(in crate::projects) use receipt::get as receipt;
pub(in crate::projects) fn active(p:&V)->Option<String>{
    ACTIVE.lock().ok()?.get(text(&p["id"])).filter(|id|!id.is_empty()).cloned()
}
pub(in crate::projects) fn summary(p:&V,link:&V,relay:bool)->V{config::summary(p,link,relay)}
pub(super) fn changes(p:&V,link:&V,t:&V)->Vec<&'static str>{
    let mut reasons=vec![];
    if t["blueprint"]["executor"]!=config::effective(p,link){reasons.push("설계 실행기")}
    basis::explain(p,t,&mut reasons);
    reasons
}
pub(super) fn result(p:&atomic::Project,t:&V)->V{
    json!({"turn":describe(&p.p,&p.link,t)})
}
pub(in crate::projects) fn describe(p:&V,link:&V,t:&V)->V{
    let mut v=view::pick(t,"id prompt reply state agent ts at createdAt updatedAt version targetVersion intent taskSize planRevision versionProposal approvedAt dispatchError decisionVersion");
    if t["state"]=="planning"&&active(p).as_deref()!=t["id"].as_str(){v["state"]=json!("interrupted")}
    for key in ["taskIds","selectedIds","omitted","proposals","proposalIds","proposalAfter","proposalPaths","proposalChecks"]{
        if t[key].is_array(){v[key]=t[key].clone()}
    }
    let cards=receipt::cards(p,t);
    if let Some(r)=rows(&p["tasks"]).iter().find(|r|r["stage"]=="planned"&&
        r["leaderTurnId"]==t["id"]&&r["launchBlock"].is_object()){
        v["dispatchError"]=json!(clean(text(&r["launchBlock"]["message"]),""));
        v["retryRevision"]=p["revision"].clone()
    }
    v["cards"]=V::Array(cards);
    v["pendingApproval"]=json!(t["blueprint"].is_object());
    if t["blueprint"].is_object(){
        let tasks=rows(&t["blueprint"]["tasks"]);
        for (k,f) in [("before","planTarget"),("choices","aiChoice"),("details","detail")]{
            v[k]=V::Array(tasks.iter().map(|r|r[f].clone()).collect())
        }
        let reasons=changes(p,link,t);
        v["planRevision"]=json!(t["planRevision"].as_u64().unwrap_or(0));
        v["stale"]=json!(!reasons.is_empty());
        v["changes"]=json!(reasons)
    }
    v
}

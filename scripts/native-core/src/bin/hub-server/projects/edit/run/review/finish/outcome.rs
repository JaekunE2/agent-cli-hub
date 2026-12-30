use super::*;
pub(super) fn failure((_,Json(e)):Reply)->V{
    let msg=if e["code"]=="AI_SELECTION_FAILED"{"모델의 검토 응답 형식을 확인하세요."}
        else{text(&e["error"])};
    json!({"verdict":"UNVERIFIED","reason":msg})
}
pub(super) fn apply(t:&mut V,v:V)->V{
    let approved=v["verdict"]=="APPROVE";
    let merge=approved&&!text(&t["worktreePath"]).is_empty();
    let (stage,status,phase)=if merge{("merge","merge-blocked","merge-blocked")}
        else if approved{("done","approved","done")}
        else if v["verdict"]=="REJECT"{("doing","rejected","paused")}
        else{("review","error","paused")};
    let note=if merge{"검토를 통과했습니다. 격리된 브랜치의 병합 상태를 Git에서 확인하세요."}else{text(&v["reason"])};
    t["stage"]=json!(stage);
    t["reviewStatus"]=json!(status);
    t["reviewPaused"]=json!(!approved||merge);
    t["reviewNote"]=json!(note);
    if merge{
        t["mergeTarget"]=v["mergeTarget"].clone();
        t["mergeCommit"]=v["mergeTarget"]["commit"].clone();
    }
    if approved{t["retryCount"]=json!(0)}
    if v["behavior"]["timing"].is_object(){t["testTimes"]["before"]=v["behavior"]["timing"].clone()}
    let mut timing=rows(&t["earlyTimes"]).to_vec();
    for item in rows(&v["items"]).iter().filter(|r|r["precheck"]==true){
        let range=json!({"at":item["startedAt"],"end":item["finishedAt"]});
        if !timing.contains(&range){timing.push(range)}
    }
    if !timing.is_empty(){t["earlyTimes"]=json!(timing[timing.len().saturating_sub(24)..])}
    let proofs=rows(&v["items"]).iter().filter(|c|c["reusable"]==true)
        .map(|c|view::pick(c,"id fingerprint reason")).collect();
    t["checkProof"]=V::Array(proofs);
    if v["items"].is_array(){
        t["checkResults"]=V::Array(rows(&v["items"]).iter().map(|r|
            view::pick(r,"id verdict reason startedAt finishedAt reused")).collect())
    }else if let Some(m)=t.as_object_mut(){m.remove("checkResults");}
    if let Some(m)=t.as_object_mut(){m.remove("reviewRun");}
    append(t,phase,false);
    json!({"ok":true,"approved":approved,"started":[],"stage":stage,"reviewStatus":status})
}

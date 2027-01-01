use super::*;
fn list(data:&V)->V{
    V::Array(data.as_array().into_iter().flatten().take(120).map(|row|
        pick(row,"id text verdict reason startedAt finishedAt reused")).collect())
}
pub(in crate::projects) fn show(card:&mut V,t:&V,remote:bool){
    if let Some(note)=t["reviewNote"].as_str().filter(|s|!s.is_empty()){
        if !remote{card["reviewNote"]=json!(crate::redaction::clean(note,""))}
        else if t["reviewPaused"]==true{
            card["reviewNote"]=json!(match t["reviewStatus"].as_str(){
                Some("rejected")=>"수정할 항목이 있습니다. 검토 결과를 확인하세요.",
                Some("merge-blocked")=>"Git에서 병합할 변경을 확인하세요.",
                _=>"검토가 일시 중지되었습니다. 허브 PC에서 상세 사유를 확인하세요."
            })
        }
    }
    if t["reviewExecution"].is_object(){card["reviewExecution"]=pick(&t["reviewExecution"],"agent model effort selectionReason fallbackCount")}
    for k in ["before","integration","integrationDiff","integrationBehavior","finalReview"]{
        if t["testTimes"][k].is_object(){card["testTimes"][k]=pick(&t["testTimes"][k],"startedAt finishedAt ran ok readOnly")}
    }
    if t["startBase"].is_object(){card["startBase"]=pick(&t["startBase"],"current commit localChanges")}
    if t["scopeAlert"].is_object(){
        card["scopeAlert"]=if remote{json!({})}else{pick(&t["scopeAlert"],"file")};
    }
    let run=&t["reviewRun"];
    if run.is_object(){
        let mut v=pick(run,"started startedAt fallbackCount retryAt");
        if run["target"].is_object(){v["target"]=pick(&run["target"],"agent model effort")}
        if let Some(checks)=run["verification"]["items"].as_array(){
            let mut items=list(&run["verification"]["items"]);
            if remote{items=V::Array(checks.iter().map(|r|pick(r,"id verdict startedAt finishedAt reused")).collect())}
            v["verification"]=json!({"items":items,"groups":run["verification"]["groups"]});
        }
        card["reviewRun"]=v
    }
    if let Some(results)=t["checkResults"].as_array(){
        card["checkResults"]=V::Array(results.iter().map(|r|pick(r,if remote{
            "id verdict startedAt finishedAt reused"
        }else{"id verdict reason startedAt finishedAt reused"})).collect())
    }
}

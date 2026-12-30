use super::*;
pub(super) fn apply(p:&V,r:&V,v:&mut V){
    let blocked=crate::projects::attention::waiting(r);
    let mut reason=text(&r["launchBlock"]["message"]).to_owned();
    if blocked&&reason.is_empty(){reason=text(&r["reviewNote"]).to_owned()}
    if reason.is_empty()&&r["scopeAlert"].is_object(){reason="담당 파일 범위를 벗어난 변경".into()}
    if r["stage"]=="planned"&&!blocked{
        let mut needs=vec![];
        let mut titles=vec![];
        for id in rows(r.get("prerequisites").unwrap_or(&r["after"])){
            let dep=rows(&p["tasks"]).iter().find(|t|t["id"]==*id);
            if dep.is_some_and(|t|t["stage"]=="done"){continue}
            needs.push(id);
            titles.push(dep.map(|t|text(&t["title"])).unwrap_or("삭제된 작업"))
        }
        reason=if r["autoExclude"]==true{"자동 실행 제외".into()}
            else if !needs.is_empty(){format!("선행 작업 대기 · {}",titles.join(", "))}
            else{text(&r["dispatchWait"]["message"]).to_owned()};
        if !needs.is_empty(){v["needs"]=json!(needs)}
    }
    v["blocked"]=json!(blocked);
    v["reason"]=json!(clean(&reason,"").chars().take(500).collect::<String>())
}

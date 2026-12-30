use super::*;
pub(super) fn overlap(p:&V,a:&V,b:&V)->bool{
    if [a,b].iter().any(|t|t["writePaths"].as_array().is_some_and(Vec::is_empty)){return false}
    if let (Some(x),Some(y))=(writer::folder(p,a),writer::folder(p,b)){
        if !writer::near(&writer::key(&x),&writer::key(&y)){return false}
    }
    writes_overlap(a,b)
}
pub(super) fn writes_overlap(a:&V,b:&V)->bool{
    if !a["writePaths"].is_array()||!b["writePaths"].is_array(){return true}
    let key=|v:&V|icu_normalizer::ComposingNormalizerBorrowed::new_nfc()
        .normalize(&format!("{}/",text(v).replace('\\',"/").trim_end_matches('/'))).to_lowercase();
    rows(&a["writePaths"]).iter().any(|x|{
        let x=key(x);
        rows(&b["writePaths"]).iter().any(|y|{
            let y=key(y);
            x.starts_with(&y)||y.starts_with(&x)
        })
    })
}
pub(super) fn check(p:&V,t:&V,b:&V,terms:&[V])->std::result::Result<(),Reply>{
    if ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0){
        return Err(conflict("보관 또는 일시정지된 프로젝트를 먼저 재개하세요."))
    }
    let follow=b["_improvement"].is_string()&&t["stage"]=="done";
    if !follow&&!matches!(text(&t["stage"]),"planned"|"doing")||b["retry"]==true&&t["stage"]!="doing"||
        b["freshContext"]==true&&(b["previousTerm"]!=t["lastRun"]["termId"]||!b["previousTerm"].is_string())||
        t["lastRun"]["apiState"]=="uncertain"||matches!(text(&t["reviewStatus"]),"awaiting-input"|"retry-queued")||
        t["stage"]=="doing"&&t["lastRun"].is_object()&&b["retry"]!=true&&b["freshContext"]!=true{
        return Err(conflict("카드 상태와 이전 실행을 확인한 뒤 다시 시작하세요."))
    }
    let tasks=rows(&p["tasks"]);
    if !auto::deps::ready(p,t){
        return Err(conflict("선행 작업을 완료한 후 시작하세요."))
    }
    let mut busy=0;
    for r in tasks.iter().filter(|r|r["id"]!=t["id"]){
        let active=terms.iter().any(|u|u["exited"].is_null()&&u["projectTask"]["projectId"]==p["id"]&&
            u["projectTask"]["taskId"]==r["id"]&&(r["stage"]!="done"||u["status"]!="idle"||
                u["queuedChatCount"]!=0||u["needsInput"]==true));
        if !active&&!r["nativeLaunch"].is_object()&&(r["stage"]!="doing"||r["reviewPaused"]==true){continue}
        if overlap(p,t,r){return Err(conflict("실행 중인 카드와 수정 경로가 겹칩니다."))}
        if r["reviewStatus"]=="awaiting-input"&&!r["nativeLaunch"].is_object(){
            let prompt=terms.iter().any(|u|u["id"]==r["termId"]&&u["exited"].is_null()&&
                (u["queuedChatCount"].as_u64().unwrap_or(0)>0||u["status"]=="busy"&&u["needsInput"]!=true));
            if !prompt&&r["lastRun"]["apiState"]!="started"{continue}
        }
        busy+=1;
    }
    if busy>=p["maxConcurrent"].as_u64().unwrap_or(2).clamp(1,6){return Err(conflict("동시 실행 한도에 도달했습니다."))}
    Ok(())
}

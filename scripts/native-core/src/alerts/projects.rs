use super::*;
fn available(t:&V,turn:&V)->bool{
    t["stage"]=="planned"&&t["leaderTurnId"]==turn["id"]&&
    !["lastRun","termId","launchBlock","reviewPaused","autoExclude"].iter().any(|k|yes(&t[*k]))
}
pub fn notices(data:&V)->Vec<V>{
    let list=if data.is_array(){rows(data)}else{rows(&data["projects"])};
    let mut out=vec![];
    let mut tasks=vec![];
    for p in list{
        let Some(id)=p["id"].as_str()else{continue};
        let turns=rows(&data["links"][id]["leaderTurns"]);
        let plans:Vec<_>=turns.iter().filter(|t|yes(&t["blueprint"])).collect();
        let n=plans.len();
        if let Some(t)=plans.last(){
            let rev=t["planRevision"].as_u64().unwrap_or_default();
            let event=format!("plan-{}-{rev}-{n}",t["id"].as_str().unwrap_or_default());
            let reason=if n>1{format!("계획 검토 대기 {n}건")}else{"계획 검토 대기".into()};
            out.push(json!({"kind":"projects","id":id,"version":t["version"],"plan":t["id"],
                "event":event,"title":p["name"],"reason":reason}));
        }
        let work=rows(&p["tasks"]);
        if let Some(t)=turns.iter().rev().find(|t|yes(&t["dispatchError"])&&work.iter().any(|w|
            available(w,t)&&rows(&t["taskIds"]).contains(&w["id"]))){
            let event=format!("dispatch-{}",t["id"].as_str().unwrap_or_default());
            out.push(json!({"kind":"projects","id":id,"version":t["version"],"plan":t["id"],
                "event":event,"title":p["name"],"reason":"작업 배정 실패"}));
        }
        for t in work{
            let reason=match t["reviewStatus"].as_str(){
                Some("merge-blocked")=>"병합 확인 필요",
                Some("awaiting-input")=>"프로젝트 답변 대기",
                Some("reviewing"|"retry-queued")=>continue,
                _ if t["stage"]=="review"=>"프로젝트 검토 대기",
                _=>continue
            };
            tasks.push(json!({"kind":"projects","id":id,"task":t["id"],"version":t["version"],
                "title":t["title"],"reason":reason}))
        }
    }
    out.extend(tasks);
    out
}

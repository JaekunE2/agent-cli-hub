use super::*;

// The caller has reserved this card. Spawn and queue its first input under the same lock.
pub(super) fn start(h:&Host,s:&mut State,mut term:V,prompt:V)->Reply{
    let Some(id)=term["id"].as_str().map(String::from)else{return fail()};
    let m=&term["meta"];
    let card=&m["projectTask"];
    let Some(run)=card["runId"].as_str().filter(|r|r.len()==36).map(String::from)else{return fail()};
    if !["projectId","taskId"].iter().all(|k|card[*k].as_str().is_some_and(|v|!v.is_empty()))||
        !matches!(m["agent"].as_str(),Some("codex"|"claude"|"agy"))||m["operator"]==true||
        !m["queuedChat"].is_null()||!m["remoteRun"].is_null()||!find::allowed(&id,m)||
        !prompt.as_str().is_some_and(crate::schedule_term::prompt){return fail()}
    if s.terms.values().any(|t|{
        let c=&t.meta["projectTask"];
        c["runId"]==run||t.exited.is_none()&&(
            c["projectId"]==card["projectId"]&&c["taskId"]==card["taskId"]||
            m["sessionId"].is_string()&&t.meta["sessionId"]==m["sessionId"])
    }){return fail()}
    if matches!(m["agent"].as_str(),Some("codex"|"agy"))&&m["sessionId"].is_null(){term["meta"]["pendingSmart"]=json!(false)}
    if h.handle(s,"/spawn",term).0!=200{return (409,json!({"ok":false,"code":"LAUNCH_FAILED",
        "delivery":"not-sent","error":"프로젝트 터미널을 시작하지 못했습니다. CLI와 작업 폴더를 확인하세요."}))}
    let t=s.terms.get_mut(&id).unwrap();
    if crate::chat::project(h,t,prompt,&run).0!=200{return (503,json!({"ok":false,"delivery":"unconfirmed"}))}
    h.overview.send_replace(());
    let mut out=t.display();
    out["ok"]=json!(true);
    out["queued"]=json!(true);
    (200,out)
}

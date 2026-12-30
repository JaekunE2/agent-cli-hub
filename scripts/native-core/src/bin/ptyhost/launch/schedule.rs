use super::*;
pub(super) fn start(h:&Host,s:&mut State,mut term:V,task:V)->Reply{
    let Some(id)=term["id"].as_str().map(str::to_owned)else{return fail()};
    let Some(run)=task["runId"].as_str().filter(|id|id.len()==36&&
        id.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'))else{return fail()};
    let m=&term["meta"];
    let now=crate::state::now();
    if !task["prompt"].as_str().is_some_and(crate::schedule_term::prompt)||
        !task["expiresAt"].as_u64().is_some_and(|at|at>now&&at<=now+3_600_000)||
        !matches!(m["agent"].as_str(),Some("codex"|"claude"|"agy"))||!m["projectTask"].is_null()||
        !m["queuedChat"].is_null()||!m["remoteRun"].is_null()||m["operator"]==true||!find::allowed(&id,m)||
        s.terms.values().any(|t|t.meta["scheduleRunId"]==run||
            m["sessionId"].is_string()&&t.meta["sessionId"]==m["sessionId"]){return fail()}
    if m["sessionId"].is_null(){term["meta"]["pendingSmart"]=json!(false)}
    term["meta"]["scheduleRunId"]=run.into();
    term["meta"]["scheduleDeadline"]=task["expiresAt"].clone();
    if h.handle(s,"/spawn",term).0!=200{return fail()}
    let t=s.terms.get_mut(&id).unwrap();
    let text=format!("{}\n\n[스케줄 실행 ID: {run}]",task["prompt"].as_str().unwrap());
    if crate::chat::scheduled(h,t,text,run).0!=200{return (503,json!({"ok":false,"delivery":"unconfirmed"}))}
    h.overview.send_replace(());
    let mut out=t.display();
    out["ok"]=true.into();
    out["queued"]=true.into();
    (200,out)
}


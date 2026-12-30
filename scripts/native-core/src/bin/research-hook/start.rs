use super::*;

pub fn run(r:&Path,s:&mut V,input:&V,director:bool,id:&str)->String{
    if !director{return "[RESEARCH HARNESS] 이 폴더는 자율 연구 프로젝트입니다. 당신은 디렉터가 아닙니다. 첫 메시지가 research/workers/<id>/TASK.md를 가리키면 워커 규칙(CLAUDE.md 끝)을 따르세요.\n".into()}
    if !id.is_empty(){s["director_session_id"]=json!(id)}
    let mut out=format!("[RESEARCH HARNESS · 디렉터] ({}) 프로젝트: {}\nstatus={} · phase={} · iteration={}",
        strv(&input["source"],"start"),strv(&s["project"],"undefined"),strv(&s["status"],"undefined"),
        strv(&s["phase"],"undefined"),s["iteration"].as_u64().unwrap_or(0));
    if let Some(w)=s["wake_at"].as_str(){out+=&format!(" · wake_at={w}")}
    out+=&format!("\nnext_action: {}\n",strv(&s["next_action"],"(없음 — PLAN.md에서 결정)"));
    if let Some(ws)=s["workers"].as_array().filter(|w|!w.is_empty()){
        out+=&format!("workers: {}\n",ws.iter().map(|w|format!("{}({}:{})",strv(&w["id"],"undefined"),strv(&w["term"],"?"),strv(&w["status"],"?"))).collect::<Vec<_>>().join(", "));
    }
    let n=unread(r);
    if n>0{out+=&format!("INBOX 읽지 않은 메시지 {n}건\n")}
    out+="--- JOURNAL.md 최근 ---\n";
    let journal=fs::read_to_string(r.join("JOURNAL.md")).unwrap_or_default();
    let mut tail=journal.trim_end().rsplit('\n').take(25).collect::<Vec<_>>();
    tail.reverse();
    if !journal.trim().is_empty(){out+=&tail.join("\n");out.push('\n')}
    out+"---\nCLAUDE.md 운영 매뉴얼에 따라, 이미 끝난 일은 반복하지 말고 이어서 진행하세요.\n"
}
pub fn failure(r:&Path,s:&mut V,input:&V)->String{
    let text=input.to_string().to_lowercase();
    let limited=["rate_limit","usage limit","limit reached","429"].iter().any(|k|text.contains(k));
    let mins=if limited{30}else{5};
    if !matches!(s["status"].as_str(),Some("paused"|"done"|"blocked")){
        s["status"]=json!("waiting");
        s["wake_at"]=json!(iso(Utc::now()+chrono::Duration::minutes(mins)));
        s["wait_reason"]=json!(if limited{"usage limit (API 429)"}else{"API error — 잠시 후 재시도"});
        s["limited"]=json!(limited);
        log(r,&format!("stop-failure: waiting {mins}m"));
    }
    String::new()
}

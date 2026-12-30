use super::*;
mod progress;
pub fn run(r:&Path,s:&mut V,input:&V,id:&str)->io::Result<String>{
    let exe=env::current_exe()?;
    let runtime=exe.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let hub=runtime.parent().ok_or(io::ErrorKind::InvalidInput)?.join("hub");
    let base=crate::research_location::directory(&hub)?;
    let cfg=crate::research_location::config(&base)?;
    let c=&cfg["autopilot"];
    let now=Utc::now();
    if strv(&s["director_session_id"],"").is_empty()&&!id.is_empty(){s["director_session_id"]=json!(id)}
    let (idle,count)=progress::update(r,s,input,now.timestamp_millis());
    let allow=|why:&str|{log(r,&format!("stop: allow ({why})"));Ok(String::new())};
    if r.join("PAUSE").exists(){return allow("PAUSE file")}
    let goal=strv(&s["config"]["goal"],"P9_review");
    let mut review=String::new();
    if s["status"]=="done"&&(goal=="P9_review"||goal=="P10_submission"&&s["review_gate"]["passed_at"].as_str().is_none()){
        review=gate::evaluate(r,s,&cfg["review"],&iso(now));
    }
    match strv(&s["status"],""){
        "paused"|"done"|"blocked"=>return allow(strv(&s["status"],"")),
        "waiting"=>{
            if DateTime::parse_from_rfc3339(strv(&s["wake_at"],"")).is_ok_and(|t|t>now){return allow("waiting")}
            s["status"]=json!("running");s["wake_at"]=V::Null;s["wait_reason"]=json!("");
        }
        _=>{}
    }
    if idle>=c["no_progress_limit"].as_u64().unwrap_or(3){
        s["status"]=json!("blocked");
        s["blocked_reason"]=json!(format!("자율 진행 {idle}턴 연속 state.json/JOURNAL.md 갱신 없음 — 같은 자리를 맴도는 것으로 보고 멈춤"));
        return allow("no progress")
    }
    let limit=if s["pacing"]==true{c["pacing_turns_per_hour"].as_u64().unwrap_or(10)}else{c["max_turns_per_hour"].as_u64().unwrap_or(40)};
    if count>=limit{
        let mins=c["throttle_wait_min"].as_i64().unwrap_or(20).clamp(1,1440);
        s["status"]=json!("waiting");
        s["wake_at"]=json!(iso(now+chrono::Duration::minutes(mins)));
        s["wait_reason"]=json!(format!("autopilot throttle ({limit} turns/h)"));
        return allow("throttle")
    }
    s["autopilot"]["turns"].as_array_mut().unwrap().push(json!(now.timestamp_millis()));
    s["autopilot"]["lastContinueAt"]=json!(iso(now));
    if s["phase"]=="P9_review"&&review.is_empty(){review=gate::evaluate(r,s,&cfg["review"],&iso(now))}
    log(r,&format!("stop: block (turns/h={})",count+1));
    Ok(reason::message(r,s,&cfg["review"],&review,runtime))
}

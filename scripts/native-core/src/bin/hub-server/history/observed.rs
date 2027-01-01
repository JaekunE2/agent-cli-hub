use super::{catalog,policy,json,V};
use std::io::{Read,Seek,SeekFrom};

// Display evidence only. Never use this to release queued input or grant approval.
pub(crate) fn annotate(terms:&mut [V]){
    let Some(policy)=policy::read()else{return};
    for t in terms{
        if t["agent"]!="codex"||t["status"]!="unknown"||!t["exited"].is_null()||
            t["needsInput"]==true||t["restoring"]==true||t["linkedTerm"].is_object(){continue}
        let Some(id)=t["sessionId"].as_str()else{continue};
        if policy.hidden.contains(id)||policy.owners.contains_key(id){continue}
        if let Some((state,at))=read(id,t){
            t["observedTurn"]=json!(state);
            // Old PTY hosts also tagged a zero stop timestamp as "aborted".
            if state!="stopped"&&t["stallReason"]["code"]=="aborted"{
                if let Some(fields)=t.as_object_mut(){fields.remove("stallReason");}
            }
            if state!="busy"{t["turnEndedAt"]=json!(at)}
        }
    }
}

fn read(id:&str,t:&V)->Option<(&'static str,i64)>{
    let src=catalog::lookup(id)?;
    if src.agent!="codex"{return None}
    let mut file=src.file()?;
    let len=file.metadata().ok()?.len();
    let start=len.saturating_sub(65536);
    file.seek(SeekFrom::Start(start)).ok()?;
    let mut buf=Vec::new();
    file.take(len-start).read_to_end(&mut buf).ok()?;
    let floor=["startedAt","lastInputAt","turnEndedAt","turnStoppedAt"].iter()
        .filter_map(|k|t[*k].as_i64()).max()?.max(t["smartSubmission"]["at"].as_i64().unwrap_or(0));
    for line in buf.split(|b|*b==b'\n').rev(){
        let Ok(e)=serde_json::from_slice::<V>(line)else{continue};
        let Some(state)=classify(&e)else{continue};
        let at=chrono::DateTime::parse_from_rfc3339(e["timestamp"].as_str()?).ok()?.timestamp_millis();
        return (at>=floor).then_some((state,at))
    }
    None
}
fn classify(e:&V)->Option<&'static str>{
    let p=&e["payload"];
    match (e["type"].as_str()?,p["type"].as_str()?){
        ("event_msg","task_complete"|"turn_complete")=>Some("done"),
        ("event_msg","turn_aborted")=>Some("stopped"),
        ("event_msg","error") if p["will_retry"]!=true=>Some("failed"),
        ("event_msg","task_started"|"user_message")=>Some("busy"),
        ("response_item","reasoning"|"function_call"|"custom_tool_call"|
            "function_call_output"|"custom_tool_call_output")=>Some("busy"),
        ("response_item","message") if p["phase"]=="commentary"=>Some("busy"),
        _=>None
    }
}

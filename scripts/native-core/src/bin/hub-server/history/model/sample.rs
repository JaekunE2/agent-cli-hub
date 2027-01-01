use super::*;

// Some(None) is a new turn or an unusable setting. It explicitly clears
// previous evidence. Only structured provider records are considered.
pub(in crate::history) fn event(agent:&str,id:&str,e:&V)->Option<Option<Hint>>{
    let p=&e["payload"];
    let kind=e["type"].as_str()?;
    let (data,key,ts)=match (agent,kind){
        ("codex","turn_context")=>(p,"model",e.get("timestamp").unwrap_or(&p["timestamp"])),
        ("codex","event_msg") if p["type"]=="model_reroute"=>(p,"to_model",&e["timestamp"]),
        ("codex","event_msg") if p["type"]=="task_started"||p["type"]=="turn_started"=>(p,"",&V::Null),
        ("claude","assistant")=>{
            let message=&e["message"];
            if !message["role"].is_null()&&message["role"]!="assistant"{return None}
            (message,"model",&e["timestamp"])
        }
        ("agy","PLANNER_RESPONSE")=>(e,if e.get("model").is_some(){"model"}else{"model_id"},&e["created_at"]),
        _=>return None,
    };
    if e["isMeta"]==true||e["isSidechain"]==true||e["isCompactSummary"]==true{return None}
    if [&e["sessionId"],&e["session_id"],&p["session_id"]].iter()
        .any(|v|!v.is_null()&&v.as_str()!=Some(id)){return None}
    Some(if key.is_empty(){None}else{hint(agent,data,key,ts)})
}

// Skip a cut first line. A final JSON object can be complete without a newline.
pub(in crate::history) fn latest(src:&Source,chunk:&[u8],partial:bool)->Option<Hint>{
    let markers:&[&str]=match src.agent{
        "codex"=>&["\"turn_context\"","\"model_reroute\"","\"task_started\"","\"turn_started\""],
        "claude"=>&["\"assistant\""],
        "agy"=>&["\"PLANNER_RESPONSE\""],
        _=>return None,
    };
    let mut rows=chunk.split(|b|*b==b'\n');
    if partial{rows.next();}
    for line in rows.rev(){
        let Ok(raw)=std::str::from_utf8(line)else{continue};
        if !markers.iter().any(|m|raw.contains(*m)){continue}
        let Ok(e)=serde_json::from_slice::<V>(line)else{continue};
        if let Some(h)=event(src.agent,&src.id,&e){return h}
    }
    None
}

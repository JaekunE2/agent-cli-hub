use super::*;

// Skip a cut first line. A final JSON object can be complete without a newline.
// Never extract settings from prompt text, tool output or titles.
pub(in crate::history) fn latest(src:&Source,chunk:&[u8],partial:bool)->Option<Hint>{
    let markers:&[&str]=match src.agent{
        "codex"=>&["\"turn_context\"","\"model_reroute\"","\"task_started\""],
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
        let p=&e["payload"];
        let ts=&e["timestamp"];
        if e["isMeta"]==true||e["isSidechain"]==true{continue}
        if [&e["sessionId"],&e["session_id"],&p["session_id"]].iter()
            .any(|id|!id.is_null()&&id.as_str()!=Some(src.id.as_str())){continue}
        match (src.agent,e["type"].as_str().unwrap_or_default()){
            ("codex","turn_context")=>return hint(src.agent,p,"model",ts),
            ("codex","event_msg") if p["type"]=="model_reroute"=>return hint(src.agent,p,"to_model",ts),
            ("codex","event_msg") if p["type"]=="task_started"=>return None,
            ("claude","assistant")=>{
                let message=&e["message"];
                if !message["role"].is_null()&&message["role"]!="assistant"{continue}
                return hint(src.agent,message,"model",ts)
            }
            ("agy","PLANNER_RESPONSE")=>{
                let field=if e.get("model").is_some(){"model"}else{"model_id"};
                return hint(src.agent,&e,field,&e["created_at"])
            }
            _=>{}
        }
    }
    None
}

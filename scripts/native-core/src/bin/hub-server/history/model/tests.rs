use super::*;
mod live_cases;
mod relay;
mod window;
const ID:&str="76543210-aaaa-4bbb-8ccc-111111111111";

fn source(agent:&'static str,root:&std::path::Path)->Source{
    Source{id:ID.into(),agent,root:root.into(),path:root.join("sample.jsonl"),mtime:std::time::SystemTime::now()}
}
fn sample(agent:&'static str,events:&[V])->Option<Hint>{
    let data=events.iter().map(|e|format!("{e}\n")).collect::<String>();
    latest(&source(agent,std::path::Path::new("")),data.as_bytes(),false)
}
fn context()->V{
    json!({"type":"turn_context","timestamp":"1970-01-01T00:00:02.400Z",
        "payload":{"model":"gpt-6.3","reasoning_effort":"high"}})
}
#[test]
fn codex_never_merges_effort_across_observations(){
    let next=|e|sample("codex",&[context(),e]);
    let changed=next(json!({"type":"event_msg","payload":{"type":"model_reroute","to_model":"gpt-6"}})).unwrap();
    assert_eq!(changed.model,"gpt-6");
    assert!(changed.effort.is_none());
    assert!(next(json!({"type":"event_msg","payload":{"type":"task_started"}})).is_none());
    for level in [V::Null,json!("unknown"),json!("private")]{
        let h=next(json!({"type":"turn_context","payload":{"model":"gpt-6.3","effort":level}})).unwrap();
        assert!(h.effort.is_none());
    }
    for bad in ["unknown","gpt-6 /private","gpt-6\nother","claude-4"]{
        assert!(next(json!({"type":"turn_context","payload":{"model":bad}})).is_none());
    }
    let src=source("codex","".as_ref());
    let row=format!("{}\n{{\"type\":\"turn_context\",",context());
    assert!(latest(&src,row.as_bytes(),true).is_none());
    assert!(latest(&src,context().to_string().as_bytes(),false).is_some());
}
#[test]
fn only_provider_metadata_is_trusted(){
    let answer=json!({"type":"assistant","sessionId":ID,"message":{"model":"claude-opus-4","effort":"max"}});
    let mut other=answer.clone();
    other["message"]["model"]=json!("claude-sonnet-4");
    other["isSidechain"]=json!(true);
    let mut foreign=other.clone();
    foreign["isSidechain"]=json!(false);
    foreign["sessionId"]=json!("other");
    let h=sample("claude",&[answer,other,foreign]).unwrap();
    assert_eq!((h.model.as_str(),h.effort.as_deref()),("claude-opus-4",Some("max")));
    let user=json!({"type":"USER_INPUT","content":"<USER_SETTINGS_CHANGE>gemini-3"});
    assert!(sample("agy",&[user]).is_none());
    let reply=json!({"type":"PLANNER_RESPONSE","model_id":"gemini-3","created_at":3000});
    assert_eq!(sample("agy",&[reply]).unwrap().at,Some(3000));
}

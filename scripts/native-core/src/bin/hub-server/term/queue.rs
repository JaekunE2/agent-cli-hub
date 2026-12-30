use serde_json::Value;

// Keep the compact overview and the queue dialog consistent. Never expose raw state or prompt text.
pub(crate) fn state(row:&Value,meta:&Value,started:&Value,live:bool)->&'static str{
    if row["nativeChat"]!=true||row["startedAt"]!=*started||
        row["sessionId"]!=meta["sessionId"]||row["agent"]!=meta["agent"]{return "uncertain"}
    match row["state"].as_str(){
        Some("queued") if row["sending"]!=true=>if live{"queued"}else{"not-sent"},
        Some("not-sent")=>"not-sent",
        _=>"uncertain"
    }
}

#[test]
fn queue_bound_to_terminal(){
    use serde_json::json;
    let term=json!({"startedAt":55,"exited":null});
    let mut meta=json!({"sessionId":"a","agent":"codex","queuedChat":[
        {"startedAt":55,"nativeChat":true,"sessionId":"a","agent":"codex","state":"queued"}]});
    let status=|m:&Value|super::display(&term,m)["queuedChatState"].clone();
    assert_eq!(status(&meta),"queued");
    assert_eq!(super::display(&json!({"startedAt":55,"exited":0}),&meta)["queuedChatState"],"not-sent");
    meta["queuedChat"][0]["sending"]=true.into();
    assert_eq!(status(&meta),"uncertain");
    meta["queuedChat"][0]["sending"]=false.into();
    meta["queuedChat"][0]["state"]="sensitive".into();
    assert_eq!(status(&meta),"uncertain");
    meta["queuedChat"][0]["state"]="queued".into();
    meta["sessionId"]="b".into();
    assert_eq!(status(&meta),"uncertain");
    meta["queuedChat"]=json!([]);
    assert_eq!(status(&meta),"");
}


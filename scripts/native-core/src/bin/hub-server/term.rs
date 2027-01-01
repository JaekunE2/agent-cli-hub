use serde_json::{json,Value};
#[path="term/queue.rs"] pub(crate) mod queue;

// PTY metadata includes launch arguments and queued messages. Expose only display fields.
#[allow(dead_code)]
pub fn public(term:&Value)->Value { display(term,&term["meta"]) }

pub(crate) fn keep_fast(source:&Value,dest:&mut Value){
    if source["agent"]=="codex"&&dest["serviceTier"].is_null()&&matches!(source["serviceTier"].as_str(),Some("default"|"fast"))&&!dest["kind"].as_str().is_some_and(|v|v!="codex"){
        dest["serviceTier"]=source["serviceTier"].clone()
    }
}

// Expose a match, never the app's private launch arguments. A rebind invalidates the pin.
fn app_pinned(meta:&Value,sid:&Value)->bool{
    if !meta["appId"].as_str().is_some_and(|s|!s.is_empty())||
        !sid.as_str().is_some_and(|s|!s.is_empty()){return false}
    if let Some(pin)=meta.get("appPinnedSessionId"){return pin==sid}
    let flag=match meta["agent"].as_str(){
        Some("agy")=>"--conversation",Some("claude")=>"--resume",Some("codex")=>"resume",_=>return false
    };
    meta["args"].as_array().is_some_and(|args|args.windows(2).any(|v|v[0]==flag&&v[1]==*sid))
}

pub fn display(term:&Value,meta:&Value)->Value {
    let mut out=json!({
        "id":term["id"],"pid":term["pid"],"cols":term["cols"],"rows":term["rows"],
        "startedAt":term["startedAt"],"exited":term["exited"],
        "operator":meta["operator"]==true,
        "queuedChatCount":meta["queuedChat"].as_array().map_or(0, Vec::len)
    });
    for field in ["title","customTitle","sessionId","appId","agent","model","effort","mode","cwd","kind","parentTermId"]{
        if let Some(v)=meta[field].as_str(){out[field]=json!(v)}
    }
    keep_fast(meta,&mut out);
    if meta["skipPermissions"]==true{out["skipPermissions"]=true.into()}
    let live=term["exited"].is_null()&&meta["hibernation"].is_null();
    out["queuedChatState"]=json!(meta["queuedChat"].as_array().and_then(|a|a.first())
        .map_or("",|r|queue::state(r,meta,&term["startedAt"],live)));
    if meta["remoteRun"]["tmuxSession"].as_str().is_some_and(|s|!s.is_empty())&&meta["remoteRun"]["serverIdentity"].is_string(){
        out["remoteReattach"]=json!(true)
    }
    let stamp=&meta["smartSubmission"];
    if let (Some(id),Some(at))=(stamp["id"].as_str(),stamp["at"].as_u64()){
        if id.len()==24&&id.bytes().all(|c|c.is_ascii_hexdigit()){
            out["smartSubmission"]=json!({"id":id,"at":at});
            if let Some(n)=stamp["attempts"].as_u64().filter(|n|*n<=3){
                out["smartSubmission"]["attempts"]=json!(n)
            }
        }
    }
    if let Some(at)=meta["parentStartedAt"].as_u64(){out["parentStartedAt"]=at.into()}
    if let Some(g)=meta["spawnedAt"].as_u64(){out["folderGeneration"]=g.into()}
    if let Some(n)=meta["workspaceFolders"]["applied"]["revision"].as_u64(){
        out["workspaceFolders"]=json!({"revision":n});
    }
    let card=&meta["projectTask"];
    if card.is_object(){
        out["projectTask"]=json!({"projectId":card["projectId"].as_str(),"taskId":card["taskId"].as_str(),
            "runId":card["runId"].as_str(),"readOnly":card["readOnly"]==true});
    }
    if let Some(id)=meta["accountId"].as_str(){out["account"]=json!({"id":id})}
    if let Some(w)=meta["windowParent"].as_object(){
        out["windowParent"]=json!({"termId":w.get("termId").and_then(Value::as_str),
            "sessionId":w.get("sessionId").and_then(Value::as_str)});
    }
    for field in ["lastInputAt","lastOutputAt","turnEndedAt","turnStoppedAt"]{
        let at=term[field].as_u64().unwrap_or_default().max(meta[field].as_u64().unwrap_or_default());
        out[field]=json!(at);
    }
    for k in ["restoring","hasInitialPrompt","startupHandling","turnActive","dispatchPending","projectMerge","research","appSession","remoteRun"]{
        if !meta[k].is_null()&&meta[k]!=false{out[k]=json!(true)}
    }
    if let Some(n)=meta["lastResizeAt"].as_u64(){out["lastResizeAt"]=json!(n)}
    for field in ["needsInput","turnAborted"]{out[field]=json!(meta[field]==true)}
    if let Some(block)=meta["startupBlock"].as_str(){out["startupBlock"]=json!(block)}
    let recent=out["turnEndedAt"].as_u64()>out["lastInputAt"].as_u64();
    out["status"]=json!(match meta["status"].as_str(){
        Some("busy")=>"busy",Some("idle")=>"idle",
        _ if recent=>"idle",_=>"unknown"
    });
    if let Some(sid)=meta["hibernation"]["sessionId"].as_str(){
        out["sessionId"]=json!(sid);
        out["hibernation"]=json!(true);
    }
    if app_pinned(meta,&out["sessionId"]){out["appPinned"]=json!(true)}
    out["appReady"]=json!(term["exited"].is_null()&&term["pid"].as_u64().is_some_and(|p|p>0)
        &&meta["projectTask"].is_null()&&meta["operator"]!=true&&meta["remoteRun"].is_null()&&meta["hibernation"].is_null()
        &&matches!(meta["agent"].as_str(),Some("codex"|"claude"|"agy"))
        &&meta["startupBlock"].is_null()&&meta["needsInput"]!=true
        &&(meta["queuedChat"].is_null()||meta["queuedChat"].as_array().is_some_and(Vec::is_empty))
        &&out["status"]=="idle"&&(recent||out["lastInputAt"]==0));
    out
}

#[test]
fn app_pin_follows_only_the_linked_conversation(){
    for (agent,flag) in [("agy","--conversation"),("claude","--resume"),("codex","resume")]{
        let mut meta=json!({"appId":"demo","agent":agent,"sessionId":"s1","args":[flag,"s1","private"]});
        let row=display(&Value::Null,&meta);
        assert_eq!(row["appPinned"],true);
        assert!(!row.to_string().contains("private"));
        meta["sessionId"]=json!("s2");
        assert!(display(&Value::Null,&meta)["appPinned"].is_null());
        meta["appPinnedSessionId"]=json!("s2");
        assert_eq!(display(&Value::Null,&meta)["appPinned"],true);
        meta["sessionId"]=json!("s1");
        assert!(display(&Value::Null,&meta)["appPinned"].is_null());
    }
}

#[test]
fn safe_overview(){
    let t=json!({"meta":{"title":"ok","args":["private"],"queuedChat":[{"text":"private"}],
        "model":{"value":"private"},"hibernation":{"sessionId":"sample"}}});
    let out=public(&t);
    assert_eq!(out["title"],"ok");
    assert_eq!(out["queuedChatCount"],1);
    assert_eq!(out["sessionId"],"sample");
    assert!(!out.to_string().contains("private"));
}

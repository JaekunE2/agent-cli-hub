use super::*;

#[test]
fn relay_keeps_known_models_without_endpoint_or_account_metadata(){
    for (agent,id) in [("codex","gpt-6.3-astra"),("codex","gpt-5.3-codex-spark"),
        ("claude","claude-opus-4-6[1m]"),("agy","gemini-4-neon-xhigh"),("agy","gpt-oss-120b-medium")]{
        let mut row=json!({"agent":agent,"model":id,"effort":"max","account":{"id":"hidden"},
            "accountId":"hidden","modelObserved":true,"effortObserved":true,"cwd":"private"});
        crate::relay::term(&mut row,false);
        assert_eq!(row,json!({"agent":agent,"model":id,"effort":"max"}));
    }
    for id in ["private","gpt-5-internal","gpt-5/secret","gpt-5.3\n","claude-opus-4"]{
        let mut row=json!({"agent":"codex","model":id,"effort":"private"});
        crate::relay::term(&mut row,false);
        assert_eq!(row,json!({"agent":"codex"}));
    }
}

#[test]
fn active_snapshot_uses_one_terminal_and_strips_internal_fields(){
    let t=json!({"sessionId":ID,"agent":"codex","model":"gpt-6.3-astra","effort":"max",
        "modelObserved":true,"effortObserved":true,"startedAt":10});
    let mut single=[t.clone()];
    let rows=active(&mut single);
    assert_eq!(rows[ID]["model"],"gpt-6.3-astra");
    assert!(rows[ID].get("effortObserved").is_none());
    assert!(active(&mut [t.clone(),t]).is_empty());
}

#[test]
fn structured_settings_are_scoped_to_the_same_model(){
    let mut e=json!({"type":"turn_context","timestamp":1800000000,
        "payload":{"collaboration_mode":{"settings":{"model":"gpt-6.3-astra","reasoning_effort":"max"}}}});
    let read=|e:&V|sample("codex",std::slice::from_ref(e)).unwrap();
    let hint=read(&e);
    assert_eq!(hint.at,Some(1800000000000));
    assert_eq!(hint.model,"gpt-6.3-astra");
    assert_eq!(hint.effort.as_deref(),Some("max"));
    e["payload"]["model"]=json!("gpt-5.4");
    assert!(read(&e).effort.is_none());
    e["payload"]["effort"]=json!("low");
    e["timestamp"]=json!("1800000000001");
    assert_eq!(read(&e).effort.as_deref(),Some("low"));
    assert_eq!(read(&e).at,Some(1800000000001));
}

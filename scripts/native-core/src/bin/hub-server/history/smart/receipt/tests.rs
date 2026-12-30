use super::*;
#[test]
fn skipped_source_restores_only_unfinished_progress(){
    let mut b=json!({"enabled":true,"currentId":"b","recent":[
        {"requestId":"b","channel":"terminal","agent":"codex","source":"queue","history":[],"status":"failed","reason":"delivery"},
        {"requestId":"a","channel":"terminal","agent":"codex","status":"running","history":[{"percent":28,"message":"test"}]}
    ]});
    let t=json!({"agent":"codex","sessionId":"original"});
    assert_eq!(source(&b,&t).as_deref(),Some("queue"));
    let mut out=view::summary("original",b.clone(),None,0);
    assert!(!out.to_string().contains("queue"));
    apply(&mut out,&json!({"ok":true,"queued":true}));
    assert_eq!(out["currentId"],"b");
    apply(&mut out,&json!({"ok":true,"queueState":"skipped"}));
    assert_eq!(out["currentId"],"a");
    assert_eq!(out["recent"][1]["history"][0]["percent"],28);
    b["recent"][0]["reason"]="cli".into();
    assert!(source(&b,&t).is_none());
    b["recent"][1]["status"]="stopped".into();
    apply(&mut b,&json!({"ok":true,"queueState":"skipped"}));
    assert!(b["currentId"].is_null());
}

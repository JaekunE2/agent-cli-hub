use super::*;
#[test]
fn bounded_results_do_not_cache_patch_contents(){
    let mut log=Log::default();
    let mut emit=|at,e:V,role:&str|{
        let raw=serde_json::to_vec(&e).unwrap();
        let mut msg=(!role.is_empty()).then(||json!({"role":role}));
        log.event("codex",&e,Line{at,raw:&raw},&mut msg,&mut Default::default())
    };
    emit(0,json!({"type":"event_msg","payload":{"type":"task_started","turn_id":"1"}}),"");
    for i in 0..5{
        let item=json!({"id":i.to_string(),"type":"McpToolCall","server":"GemLatch","tool":"safe_patch",
            "arguments":{"edits":[{"path":"한글.js"}]},"status":"completed",
            "result":{"content":[{"text":"[SNAPSHOT] sample\n--- a/한글.js\n+++ b/한글.js\n@@ -1 +1,2 @@\n-old\n+new\n+new2"}]}});
        let event=json!({"type":"event_msg","payload":{"type":"item_completed","item":item}});
        emit(1+i,event.clone(),"");
        emit(101+i,event,"");
    }
    emit(9,json!({"payload":{"type":"message","role":"assistant"}}),"assistant");
    emit(10,json!({"type":"event_msg","payload":{"type":"task_complete","turn_id":"1"}}),"");
    let r=&log.results[&9];
    assert!(r.files[0].partial);
    assert_eq!(r.files[0].refs.len(),4);
    assert_eq!(r.summary["files"][0],json!({"hasDiff":true,"path":"한글.js","added":10,"removed":5}));
    assert!(!r.summary.to_string().contains("new2"));
}
#[test]
fn check_metrics_keep_duration_and_exclude_raw_arguments(){
    let t=|s|json!(format!("2026-01-01T00:00:0{s}Z"));
    let cmd=json!(["pwsh","-Command","node --test a.test.js"]);
    let mut c=checks::parse(&cmd,&t(1),&json!("testdir")).unwrap();
    c.begin(&t(3));
    let mut turn=Turn::default();
    turn.check(c,false,&json!("ok 1 - test\n# pass 1\n# duration_ms 118.2"),&t(6));
    let v=&turn.checks[0];
    assert_eq!(v["waitMs"],2000);
    assert_eq!(v["runMs"],3000);
    assert_eq!(v["durationMs"],118);
    assert_eq!(v["count"],1);
    assert!(!v.to_string().contains("a.test.js"));
    assert!(checks::parse(&json!("npm test && echo nope"),&V::Null,&V::Null).is_none());
}
#[test]
fn pytest_total_and_duration_share_line(){
    let c=checks::parse(&json!("pytest"),&V::Null,&V::Null).unwrap();
    let mut turn=Turn::default();
    turn.check(c,false,&json!("=== 17 passed, 2 skipped in 4.03s ==="),&V::Null);
    assert_eq!(turn.checks[0]["count"],17);
    assert_eq!(turn.checks[0]["durationMs"],4030);
}

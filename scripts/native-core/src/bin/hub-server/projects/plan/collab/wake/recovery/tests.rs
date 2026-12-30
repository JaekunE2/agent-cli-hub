use super::*;
#[test]
fn a_crashed_cli_is_eligible_once_and_only_after_cooldown(){
    let p=json!({"id":"p","autopilot":true,"tasks":[{"id":"x","stage":"doing","lastSessionId":"s",
        "reviewStatus":"error","reviewPaused":true,"lastRun":{"termId":"t","runId":"r","agent":"codex",
        "startedAt":123,"crashAt":250,"promptDigest":"sample"}}]});
    let t=json!({"id":"t","projectTask":{"projectId":"p","taskId":"x","runId":"r"},"sessionId":"s","agent":"codex",
        "exited":5,"startedAt":123,"queuedChatCount":0});
    let mut b=json!({"team":{"since":5,"recoverySince":25,"sessions":{}}});
    let people=vec![json!({"sessionId":"s","taskId":"x"})];
    let mut c=Room{p:&p,b:&mut b,terms:&[t],people,at:500,remote:false};
    let mut pending=json!({});
    assert!(!reserve(&mut c,&mut pending).unwrap());
    assert_eq!(pending["wait"],true);
    c.at+=90000;
    let mut out=json!({});
    assert!(reserve(&mut c,&mut out).unwrap());
    assert_eq!(out["recovery"]["_recover"]["sessionId"],"s");
    assert!(!reserve(&mut c,&mut json!({})).unwrap());
    c.b["team"]["attempts"]=json!({});
    c.b["team"]["recoverySince"]=json!(300);
    assert!(!reserve(&mut c,&mut json!({})).unwrap());
    c.b["team"]["recoverySince"]=json!(0);
    assert!(!reserve(&mut c,&mut json!({})).unwrap());
}

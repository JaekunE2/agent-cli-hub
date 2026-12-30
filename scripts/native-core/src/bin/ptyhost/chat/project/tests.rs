use super::*;
fn task(id:&str,waiting:bool)->V{
    json!({"id":id,"stage":"doing","title":"test","lastRun":{"termId":id,"runId":id,"startedAt":1},
        "reviewStatus":if waiting{"awaiting-input"}else{""}})
}
fn snapshot(p:&V)->Runs{
    let mut runs=Runs::new();
    capacity::record(p,&mut runs).unwrap();
    runs
}
#[test]
fn respects_waits_and_rejects_duplicate_owners(){
    let mut p=json!({"id":"p","maxConcurrent":1,"tasks":[task("a",true),task("b",false)]});
    let first=snapshot(&p);
    assert!(first["a"].waiting);
    assert!(!first["b"].waiting);
    assert_eq!(first["a"].slots,0);
    p["tasks"][1]["stage"]=json!("review");
    let second=snapshot(&p);
    assert_eq!(second["a"].slots,1);
    assert_eq!(first["a"].scope,second["a"].scope);
    p["tasks"][0]["writePaths"]=json!(["src"]);
    assert_ne!(first["a"].scope,snapshot(&p)["a"].scope);
    p["tasks"][1]=task("a",false);
    assert!(capacity::record(&p,&mut Runs::new()).is_none());
}
#[test]
fn pending_api_takes_a_slot_but_paused_or_finished_work_does_not(){
    let mut p=json!({"id":"p","maxConcurrent":2,"tasks":[task("a",true),
        {"id":"b","stage":"planned","nativeLaunch":{"apiAttemptId":"req","runId":"req"}},
        {"id":"c","stage":"doing","reviewPaused":true},
        {"id":"d","stage":"doing","lastRun":{"endedAt":1}}]});
    assert_eq!(snapshot(&p)["a"].slots,1);
    p["tasks"][1]=json!({"id":"b","stage":"doing","reviewStatus":"awaiting-input",
         "lastRun":{"apiChatId":"x","apiState":"waiting"}});
    assert_eq!(snapshot(&p)["a"].slots,2);
}

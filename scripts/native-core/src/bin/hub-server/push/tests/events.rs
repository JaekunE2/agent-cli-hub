use super::*;
fn term()->V{
    json!({"id":"1","startedAt":1000,"sessionId":"test","agent":"codex","status":"idle",
        "lastInputAt":1200,"turnEndedAt":1900,"lastOutputAt":1900,"customTitle":"기존 작업"})
}
#[test]
fn no_replay_and_idle_requires_confirmation(){
    let mut w=observe::Watch::default();
    let mut tasks=[term()];
    for at in [2000,2400,2800]{assert!(w.sample(&tasks,at).is_empty())}
    tasks[0]["lastInputAt"]=3000.into();
    tasks[0]["status"]="busy".into();
    assert!(w.sample(&tasks,3200).is_empty());
    tasks[0]["turnEndedAt"]=3400.into();
    tasks[0]["status"]="idle".into();
    assert!(w.sample(&tasks,3500).is_empty());
    let events=w.sample(&tasks,4500);
    assert_eq!(events,vec![json!({"agent":"codex","target":"term:1","title":"기존 작업","status":"done"})]);
    for at in [5000,9000,15000]{assert!(w.sample(&tasks,at).is_empty())}
    tasks[0]["turnEndedAt"]=20000.into();
    assert!(w.sample(&tasks,20500).is_empty());
    tasks[0]["seenAt"]=20900.into();
    assert!(w.sample(&tasks,21000).is_empty());
}
#[test]
fn waiting_once_after_rebind_and_no_prompt_in_title(){
    let mut w=observe::Watch::default();
    let mut tasks=[term()];
    tasks[0]["needsInput"]=true.into();
    assert!(w.sample(&tasks,5000).is_empty());
    assert!(w.sample(&tasks,5100).is_empty());
    tasks[0]["sessionId"]="next".into();
    tasks[0]["customTitle"]="D:\\private\\sample".into();
    assert!(w.sample(&tasks,5200).is_empty());
    tasks[0]["lastInputAt"]=5300.into();
    let events=w.sample(&tasks,5500);
    assert_eq!(events,vec![json!({"agent":"codex","target":"term:1","status":"waiting"})]);
    assert!(w.sample(&tasks,5700).is_empty());
    tasks[0]["projectTask"]=json!({"taskId":"card"});
    tasks[0]["lastInputAt"]=5800.into();
    assert!(w.sample(&tasks,6000).is_empty());
}

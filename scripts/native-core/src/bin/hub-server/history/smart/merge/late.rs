use super::*;
pub(super) fn confirmed(saved:&V,live:&V,now:i64)->bool{
    if saved["status"]!="failed"||saved["channel"]!="terminal"||saved["agent"]!="codex"||
        !saved["reason"].is_null()&&saved["reason"]!="delivery"||
        !saved["history"].as_array().is_some_and(Vec::is_empty)||
        live["agent"]!="codex"||live["channel"]!="terminal"||!saved["requestId"].is_string()||
        saved["requestId"]!=live["requestId"]{return false}
    let Some(end)=saved["endedAt"].as_i64()else{return false};
    live["history"].as_array().is_some_and(|rows|rows.iter().any(|e|
        e["at"].as_i64().is_some_and(|at|at>=end&&at<=now.saturating_add(1000))&&
        e["message"].as_str().is_some_and(|m|!m.trim().is_empty())))
}
#[test]
fn require_matching_report_after_delivery_failure(){
    use serde_json::json;
    let mut old=json!({"channel":"terminal","agent":"codex","status":"failed","reason":"delivery",
        "endedAt":10,"startedAt":6,"requestId":"a","history":[]});
    let mut live=json!({"channel":"terminal","agent":"codex","status":"running","startedAt":7,
        "changedAt":13,"requestId":"a","history":[{"message":"진행","at":13}]});
    assert!(confirmed(&old,&live,20));
    let r=super::overlay(&mut vec![old.clone()],&json!("a"),live.clone()).unwrap();
    assert_eq!(r["status"],"running");
    assert_eq!(r["startedAt"],6);
    assert!(r.get("endedAt").is_none()&&r.get("reason").is_none());
    for t in [8,1021]{live["history"][0]["at"]=json!(t);assert!(!confirmed(&old,&live,20))}
    live["history"][0]["at"]=json!(13);
    old["reason"]=json!("cli");
    assert!(!confirmed(&old,&live,20));
    old["status"]=json!("stopped");
    assert!(!confirmed(&old,&live,20));
}

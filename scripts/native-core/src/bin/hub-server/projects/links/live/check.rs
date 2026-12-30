use super::*;
pub(super) fn bound(p:&V,r:&V,v:&V)->bool{
    if p["id"]!=v["projectId"]||r["taskId"]!=v["taskId"]||r["agent"].is_string()&&r["agent"]!=v["agent"]{
        return false
    }
    let account=|s:&V|s.as_str().filter(|s|!matches!(*s,""|"default")).map(String::from);
    if account(&r["account"])!=account(&v["account"]){return false}
    p["tasks"].as_array().into_iter().flatten().any(|t|{
        let last=&t["lastRun"];
        t["id"]==r["taskId"]&&t["lastSessionId"]==r["sessionId"]&&
        last["termId"]==v["termId"]&&last["startedAt"]==v["startedAt"]&&last["agent"]==v["agent"]
    })
}
#[test]
fn only_matching_session_and_attempt(){
    let p=json!({"id":"p","tasks":[{"id":"t","lastSessionId":"s","lastRun":{"agent":"claude",
        "termId":"1","startedAt":4}}]});
    let r=json!({"taskId":"t","sessionId":"s","account":"x","agent":"claude"});
    let v=json!({"taskId":"t","projectId":"p","termId":"1","startedAt":4,"account":"x","agent":"claude"});
    assert!(bound(&p,&r,&v));
    for k in ["taskId","projectId","termId","startedAt","account","agent"]{
        let mut wrong=v.clone();wrong[k]=json!("other");assert!(!bound(&p,&r,&wrong));
    }
    let mut wrong=r.clone();wrong["sessionId"]=json!("s2");assert!(!bound(&p,&wrong,&v));
}

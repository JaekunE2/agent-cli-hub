use super::{V,json};
pub(super) fn apply(out:&mut V,t:&V,now:i64){
    if out["enabled"]!=true{return}
    let sub=&t["smartSubmission"];
    let Some(at)=sub["at"].as_i64().filter(|n|*n>0&&Some(*n)>=t["startedAt"].as_i64())else{return};
    let Some(id)=sub["id"].as_str().filter(|s|s.len()==24&&s.bytes().all(|b|b.is_ascii_hexdigit()))else{return};
    let Some(rows)=out["recent"].as_array_mut()else{return};
    if rows.iter().any(|r|r["requestId"]==id||r["startedAt"].as_i64().is_some_and(|n|n>=at)){return}
    let stopped=t["turnStoppedAt"].as_i64().filter(|s|*s>=at);
    let mut row=json!({"requestId":id,"status":"sending","channel":"terminal","agent":t["agent"],
        "startedAt":at,"deliveredAt":at,"history":[],"percent":null,"message":""});
    let elapsed=now.saturating_sub(at);
    if let Some(n)=stopped{
        row["status"]=json!("stopped");row["endedAt"]=json!(n);
    }else if !t["exited"].is_null()||elapsed>=120000{
        row["status"]=json!("unverified");row["reason"]=json!("delivery");
        row["endedAt"]=json!(if elapsed>=120000{at.saturating_add(120000)}else{at.max(t["lastOutputAt"].as_i64().unwrap_or(0))});
    }else if elapsed>=8000{row["status"]=json!("reconnecting")}
    rows.insert(0,row);
    rows.truncate(15);
    out["currentId"]=json!(id);
    out["updatedAt"]=json!(at.max(out["updatedAt"].as_i64().unwrap_or(0)));
}
#[test]
fn late_dispatch_never_masks_a_newer_turn(){
    let id="b".repeat(24);
    let t=json!({"agent":"codex","startedAt":1,"smartSubmission":{"id":id,"at":30}});
    let mut out=json!({"enabled":true,"recent":[{"startedAt":15}]});
    apply(&mut out,&t,90);
    assert_eq!(out["recent"][0]["status"],"sending");
    assert_eq!(out["currentId"],id);
    let mut next=json!({"enabled":true,"recent":[{"startedAt":35,"requestId":"new"}]});
    apply(&mut next,&t,10000);
    assert_eq!(next["recent"][0]["requestId"],"new");
    let mut late=json!({"enabled":true,"recent":[]});
    apply(&mut late,&t,125000);
    assert_eq!(late["recent"][0]["status"],"unverified");
}

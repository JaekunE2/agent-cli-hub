use super::*;

// Only in-process jobs are orphaned after a server restart. The PTY lives independently.
pub(super) fn restore(book:&mut V,boot:i64,pending:impl FnOnce()->Option<bool>)->bool{
    let Some(rows)=book["recent"].as_array_mut()else{return false};
    let mut pending=Some(pending);
    let mut answer=None;
    let mut changed=false;
    for row in rows{
        if !matches!(row["channel"].as_str(),Some("direct"|"structured"))||
            !matches!(row["status"].as_str(),Some("running"|"sending"|"waiting"|"approval"|"working"|"queued"))||
            !row["endedAt"].is_null()||row["changedAt"].as_i64().or_else(||row["startedAt"].as_i64()).unwrap_or(0)>=boot{continue}
        if row["channel"]=="structured"&&row["status"]=="waiting"{
            if let Some(read)=pending.take(){answer=read()}
            match answer{
                Some(true)=>{row["changedAt"]=json!(boot);changed=true;continue}
                None=>continue,
                Some(false)=>()
            }
        }
        row["status"]=json!("stopped");
        row["endedAt"]=json!(boot);
        row["changedAt"]=json!(boot);
        for k in ["candidate","confirming","waitingSince"]{row.as_object_mut().unwrap().remove(k);}
        changed=true;
    }
    changed
}
#[test]
fn only_orphaned_providers_stop_once(){
    let mut b=json!({"recent":[
        {"channel":"terminal","status":"running","startedAt":1},
        {"channel":"direct","status":"running","startedAt":3,"candidate":"pending"},
        {"channel":"structured","status":"waiting","startedAt":7},
        {"channel":"structured","status":"running","startedAt":11},
        {"channel":"direct","status":"done","startedAt":5}
    ]});
    assert!(restore(&mut b,10,||Some(true)));
    let r=&b["recent"];
    assert_eq!(r[0]["status"],"running");
    assert_eq!(r[1]["endedAt"],10);
    assert!(r[1].get("candidate").is_none());
    assert_eq!(r[2]["status"],"waiting");
    assert_eq!(r[3]["status"],"running");
    assert_eq!(r[4]["status"],"done");
    assert!(!restore(&mut b,10,||panic!()));
    assert!(restore(&mut b,12,||Some(false)));
    assert_eq!(b["recent"][2]["status"],"stopped");
}

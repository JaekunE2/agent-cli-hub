use super::*;
#[test]
fn live_stop_and_permission_are_bound_to_a_single_turn(){
    let base=json!({"enabled":true,"currentId":"a","recent":[
        {"agent":"codex","requestId":"a","channel":"terminal","status":"done","startedAt":100,
        "endedAt":240,"percent":100,"history":[{"percent":56,"message":"진행"},{"percent":100}]}]});
    let mut t=json!({"agent":"codex","startedAt":70,"turnStoppedAt":210,"smartSubmission":{"id":"a"}});
    let mut r=base.clone();
    apply(&mut r,&t);
    assert_eq!(r["recent"][0]["status"],"stopped");
    assert_eq!(r["recent"][0]["percent"],56);
    assert_eq!(r["recent"][0]["message"],"진행");
    for at in [90,300]{t["turnStoppedAt"]=at.into();r=base.clone();apply(&mut r,&t);assert_eq!(r,base)}
    t["turnStoppedAt"]=0.into();
    apply(&mut r,&t);assert_eq!(r,base);
    t["turnAborted"]=true.into();t["turnEndedAt"]=220.into();
    apply(&mut r,&t);assert_eq!(r["recent"][0]["status"],"stopped");
    t["turnAborted"]=false.into();r=base.clone();
    t["turnStoppedAt"]=210.into();t["smartSubmission"]["id"]="old".into();
    apply(&mut r,&t);assert_eq!(r,base);
    t["smartSubmission"]["id"]="a".into();t["turnStoppedAt"]=V::Null;
    r["recent"][0]["endedAt"]=V::Null;r["recent"][0]["status"]="running".into();
    t["needsInput"]=true.into();apply(&mut r,&t);assert_eq!(r["recent"][0]["status"],"waiting");
    t["startupBlock"]="permission".into();apply(&mut r,&t);assert_eq!(r["recent"][0]["status"],"approval");
}


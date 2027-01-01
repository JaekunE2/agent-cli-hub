use super::*;
use super::super::tests::device;
mod loopback;
mod scenario;

fn term()->V{
    json!({"id":"7","appReady":true,"status":"idle","agent":"claude","sessionId":"fixture-7",
        "startedAt":100,"lastInputAt":200,"turnEndedAt":300,"queuedChatCount":0,"exited":null})
}
fn event()->V{json!({"target":"term:7","status":"done"})}
fn reply(id:&str,sub:&V)->V{
    json!({"action":"reply","replyId":id,"subscription":sub,"confirmed":true,"target":"term:7","text":"한 번만"})
}
#[test]
fn only_current_turn_and_active_grants(){
    let dir=tempfile::tempdir().unwrap();
    let file=dir.path().join("push.json");
    let s=Service::open(file.clone()).unwrap();
    let mut d=s.data.lock().unwrap();
    let sub=device();
    d.change(&sub,true).unwrap();
    let owner="relay:phone";
    assert!(d.grants.notices(&event(),&[term()],1000).is_empty());
    assert_eq!(d.grants.allow(&sub,owner,u64::MAX,1000),3601000);
    for (k,v) in [("needsInput",json!(true)),("operator",json!(true)),("turnActive",json!(true)),
        ("responseKind",json!("approval")),("queuedChatCount",json!(1)),("remoteRun",json!(true)),
        ("appReady",json!(false)),("exited",json!(0)),("status",json!("busy"))]{
        let mut t=term();t[k]=v;
        assert!(d.grants.notices(&event(),&[t],1000).is_empty());
    }
    let issue=|g:&mut Grants|reply(&g.notices(&event(),&[term()],1000)[text(&sub["endpoint"])].0,&sub);
    let v=issue(&mut d.grants);
    assert!(d.claim(&v,&sub,owner,301000,&[term()]).is_err());
    for k in ["lastInputAt","startedAt","turnEndedAt","sessionId"]{
        let v=issue(&mut d.grants);
        let mut other=term();other[k]=json!(456);
        assert!(d.claim(&v,&sub,owner,1050,&[other]).is_err());
        assert!(d.claim(&v,&sub,owner,1050,&[term()]).is_err());
    }
    let v=issue(&mut d.grants);
    assert!(d.claim(&v,&sub,"relay:other",1050,&[term()]).is_err());
    assert!(d.claim(&v,&sub,owner,3601000,&[term()]).is_err());
    d.grants.revoke(Some("phone"));
    assert!(d.claim(&v,&sub,owner,1050,&[term()]).is_err());
    d.grants.allow(&sub,owner,u64::MAX,1000);
    assert!(Service::open(file).unwrap().data.lock().unwrap().grants.0.is_empty());
    d.change(&sub,false).unwrap();
    assert!(d.grants.0.is_empty());
}

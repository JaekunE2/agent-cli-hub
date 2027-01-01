use super::*;

#[test]
fn action_approval_is_single_use_and_cannot_be_retargeted(){
    let job=detached(json!({"id":"one","agent":"local","messages":[]}),false,true).unwrap();
    let request=json!({"action":"answer","id":"one","promptId":"prompt","value":"allow-once"});
    let install=|end|{
        let (tx,rx)=mpsc::channel();
        let view=json!({"id":"prompt","localOnly":true,"buttons":[{"value":"allow-once"}]});
        job.live.lock().unwrap().question=Some(Pending{view,tx,end});
        rx
    };
    let late=install(Instant::now());
    assert!(job.answer(&request).is_err());
    assert!(late.try_recv().is_err());
    let timely=install(Instant::now()+TTL);
    for key in ["args","account","model","command","path","approved","promptId","value","id","action","settingsRevision"]{
        let mut changed=request.clone();
        changed[key]=json!("changed");
        assert!(job.answer(&changed).is_err(),"{key}");
    }
    job.answer(&request).unwrap();
    assert!(job.answer(&request).is_err());
    assert_eq!(timely.try_recv().unwrap(),"allow-once");
    assert!(timely.try_recv().is_err());
}

use super::*;
#[test]
fn only_observed_abnormal_exit_can_be_considered(){
    for n in [0,130,137,143,3221225786u64,5]{
        let mut t=json!({"lastRun":{"promptDigest":"sample"}});
        record(&mut t,&json!({"exited":n}));
        assert_eq!(t["lastRun"]["crashAt"].is_number(),n==5);
    }
    let mut t=json!({"lastRun":{"promptDigest":"sample"}});
    record(&mut t,&json!({"exited":5,"turnAborted":true}));
    assert!(t["lastRun"]["crashAt"].is_null());
    t["lastRun"]["promptDigest"]=V::Null;
    record(&mut t,&json!({"exited":5}));
    assert!(t["lastRun"]["crashAt"].is_null())
}

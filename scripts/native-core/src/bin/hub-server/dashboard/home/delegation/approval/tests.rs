use super::*;
#[test]
fn delegation_rejects_expired_cancelled_altered_and_duplicate_answers(){
    let add=|id:&str,end|{
        let (reply,rx)=oneshot::channel();
        PENDING.lock().unwrap().push(Request{row:json!({"id":id}),end,reply});
        rx
    };
    let mut expired=add("expired",Instant::now());
    assert!(resolve(&json!({"id":"expired","approved":true})).is_err());
    assert!(expired.try_recv().is_err());
    drop(add("cancelled",Instant::now()+TTL));
    assert!(resolve(&json!({"id":"cancelled","approved":true})).is_err());
    let mut ok=add("once",Instant::now()+TTL);
    assert!(resolve(&json!({"id":"once","approved":true,"agent":"other"})).is_err());
    let answer=json!({"id":"once","approved":true});
    resolve(&answer).unwrap();
    assert!(ok.try_recv().unwrap());
    assert!(resolve(&answer).is_err());
}

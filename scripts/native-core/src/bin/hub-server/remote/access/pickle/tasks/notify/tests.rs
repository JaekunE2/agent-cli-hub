use super::*;
#[test]
fn notifications_bind_the_original_session(){
    let t=json!({"id":"7","agent":"codex","pid":42,"startedAt":2,"sessionId":"one"});
    let mut db=json!({});
    let mut item=json!({"id":"P3","watch":["t:7"],"title":"untrusted","text":"untrusted"});
    assert!(!update(&mut db,"reply",&item,None).unwrap());
    assert!(!update(&mut db,"watch",&item,Some(stamp(&t))).unwrap());
    assert!(update(&mut db,"reply",&item,None).unwrap());
    let w=&db["watchers"]["P3"][0];
    let q=message(&item,w,&t).unwrap();
    assert!(!q.to_string().contains("untrusted"));
    assert_eq!(q["expectedSessionId"],"one");
    for key in ["id","startedAt","pid","agent","sessionId"]{
        let mut changed=t.clone();
        changed[key]=V::Null;
        assert!(message(&item,w,&changed).is_err())
    }
    item["watch"]=json!([]);
    assert!(message(&item,w,&t).is_err());
    update(&mut db,"watch",&item,None).unwrap();
    assert!(!update(&mut db,"reply",&item,None).unwrap());
}

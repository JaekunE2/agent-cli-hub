use super::*;

#[test]
fn approval_must_not_change_or_expire(){
    let mut v=json!({"requester":"hub-cleanup","status":"pending","type":"cleanup-confirm","title":"synthetic",
        "createdAt":now(),"ttlMs":60000,"seal":"fixture"});
    assert!(eligible(&v));
    let first=marker(&v);
    v["messageId"]=json!(1);
    v["sentAt"]=json!(now());
    assert_eq!(marker(&v),first);
    v["title"]=json!("different");
    assert_ne!(marker(&v),first);
    v["createdAt"]=json!("2020-01-01T00:00:00Z");
    assert!(!eligible(&v));
    v["createdAt"]=json!(now());
    v["input"]=json!(true);
    assert!(!eligible(&v));
}

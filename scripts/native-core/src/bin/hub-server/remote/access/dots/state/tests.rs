use super::*;
pub(in super::super) fn verify(){
    decide::verify();
    let t=json!({"id":2,"agent":"codex","startedAt":1,"pid":89,"sessionId":"old"});
    let d=db().unwrap();
    assert_eq!(d["mode"],"ask");
    assert!(!permitted(&d,&t));
    transaction(|d|{control::grant(d,&t,"user",&V::Null)?;Ok(V::Null)}).unwrap();
    let d=db().unwrap();
    assert!(permitted(&d,&t));
    for k in ["sessionId","startedAt","pid","agent"]{
        let mut skipped=t.clone();skipped[k]=V::Null;
        assert!(!permitted(&d,&skipped))
    }
    let v=json!({"dispatchKey":"m/0","target":binding(&t),"context":"msg"});
    let (j,existed)=jobs::reserve(&v).unwrap();
    assert!(!existed);
    let job=jobs::bind(text(&j["id"]),&t).unwrap();
    assert!(matches(&t,&job));
    let (again,existed)=jobs::reserve(&v).unwrap();
    assert!(existed);
    assert_eq!(again["id"],job["id"]);
    assert!(jobs::valid("m/0"));
    assert!(!jobs::valid("x\n/1"));
    assert!(query::target(&[t],&json!({"termId":1})).is_err());
    let list=[json!({"id":1,"title":"shared one"}),json!({"id":2,"title":"shared two"})];
    assert!(query::target(&list,&json!({"query":"shared"})).is_err());
    assert_eq!(query::target(&list,&json!({"query":"shared one"})).unwrap().unwrap()["id"],1);
}

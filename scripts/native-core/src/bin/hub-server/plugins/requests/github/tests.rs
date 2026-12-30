use super::*;
#[test]
fn import_requires_an_allowed_repo_label_and_author(){
    for s in ["x/..","a/repo/a","x@fake/repo","https://invalid","/b"]{
        assert!(setting(&json!({"github":s})).is_err())
    }
    let cfg=json!({"github":{"repo":"a/b","label":"Request"}});
    let opt=setting(&cfg).unwrap();
    let mut db=json!({"items":[]});
    let mut v=json!({"labels":["bug","request"],"title":"Issue","state":"open","number":1,"html_url":"javascript:alert()"});
    assert!(ingest::issue(&mut db,&cfg,&opt,&v).unwrap().is_none());
    v["author_association"]=json!("MEMBER");
    assert_eq!(ingest::issue(&mut db,&cfg,&opt,&v).unwrap(),Some(json!("R1")));
    assert!(ingest::issue(&mut db,&cfg,&opt,&v).unwrap().is_none());
    assert_eq!(db["items"][0]["gh"]["url"],"https://github.com/a/b/issues/1");
    assert_eq!(db["items"][0]["type"],"bug");
    v["state"]=json!("closed");
    v["state_reason"]=json!("not_planned");
    ingest::issue(&mut db,&cfg,&opt,&v).unwrap();
    assert_eq!(db["items"][0]["status"],"dropped");
    v["state"]=json!("open");
    ingest::issue(&mut db,&cfg,&opt,&v).unwrap();
    assert_eq!(db["items"][0]["status"],"open");
    v["number"]=json!(2);
    v["labels"]=json!(["bug"]);
    assert!(ingest::issue(&mut db,&cfg,&opt,&v).unwrap().is_none())
}

#[test]
fn note_is_never_a_status_echo_or_cross_repo(){
    let opt=json!({"repo":"a/b"});
    let mut db=json!({"items":[{"id":"R1","gh":{"repo":"a/b","number":1}}]});
    let mut c=json!({"id":1,"body":"comment","issue_url":"https://api.github.com/repos/a/x/issues/1","author_association":"OWNER"});
    assert!(ingest::note(&mut db,&opt,&c).unwrap().is_none());
    c["issue_url"]=json!("https://api.github.com/repos/a/b/issues/1");
    assert!(ingest::note(&mut db,&opt,&c).unwrap().is_some());
    assert!(ingest::note(&mut db,&opt,&c).unwrap().is_none());
    c["id"]=json!(2);
    c["body"]=json!(MARK);
    assert!(ingest::note(&mut db,&opt,&c).unwrap().is_none());
}

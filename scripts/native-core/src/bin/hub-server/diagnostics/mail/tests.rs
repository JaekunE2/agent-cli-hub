use super::*;
#[test]
fn metadata_only_and_explicit_destination(){
    let mut cfg=json!({"to":"test@example.invalid","from":"source@example.invalid","apiKey":"hidden-key"});
    let incident=json!({"tag":"private-path","code":"private-message","at":1725,"detail":"private text"});
    assert!(payload(&cfg,&incident,"test").is_none());
    cfg["enabled"]=true.into();
    let body=payload(&cfg,&incident,"test").unwrap();
    assert_eq!(body["subject"],"Agent CLI Hub - server");
    assert!(!body.to_string().contains("private")&&!body.to_string().contains("hidden-key"));
    for s in ["","a@test,b@test","a@test\nb@example.net","a@b@c"]{
        cfg["to"]=s.into();
        assert!(payload(&cfg,&incident,"test").is_none());
    }
}

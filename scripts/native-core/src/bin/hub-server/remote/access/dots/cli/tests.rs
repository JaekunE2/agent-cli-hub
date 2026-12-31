use super::*;
#[test]
fn modern_dot_ids(){
    let id=format!("{}~{}","a".repeat(48),"b".repeat(48));
    let raw=json!([{"id":id},{"id":"--config"},{"id":"bad/arg"},{"id":"a".repeat(257)}]);
    let list=output::dots(&raw).unwrap();
    assert_eq!(rows(&list["dots"]).len(),1);
    assert_eq!(list["dots"][0]["id"],id);
}
#[test]
fn turn_boundary_and_deleted_messages(){
    let t=Target{home:String::new(),dot:"test".into(),key:"k".into()};
    let raw=json!({"messages":[
        {"id":"1","preview":"공동 작업 요청 · sample"},
        {"id":"2","preview":"reply","account_user_id":"calpico-member-f"},
        {"id":"3","preview":"extra","account_user_id":"calpico-member-f","message_metadata":{"turn_trigger":"task"}},
        {"id":"4","preview":"removed","deleted_at":"now"},
        {"id":"5","preview":"normal"},
        {"id":"6","preview":"reply","account_user_id":"calpico-member-f"}]});
    let p=output::messages(&t,&raw).unwrap();
    let a=rows(&p["messages"]);
    assert_eq!(a.len(),5);
    assert_eq!(a[1]["relay"],true);
    assert_eq!(a[2]["unsolicited"],true);
    assert!(a[2]["relay"].is_null()&&a[4]["relay"].is_null());
    assert_eq!(p["relayKey"],"k")
}
#[test]
fn attachments_require_safe_names_and_matching_size(){
    let mut c=Command::new("fixture");
    let f=|name:&str,n:usize|json!([{"name":name,"size":n,"buffer":"MTIz"}]);
    let d=send::attach(&mut c,&f("한글.txt",3)).unwrap();
    assert_eq!(std::fs::read(d.path().join("0/한글.txt")).unwrap(),b"123");
    for n in ["../escape","a/file","NUL.txt","bad\\a","auth.json"]{assert!(send::attach(&mut c,&f(n,3)).is_err())}
    assert!(send::attach(&mut c,&f("size",2)).is_err())
}

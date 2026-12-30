use super::*;
#[test]
fn api_scope(){
    let base="https://api.github.com";
    for path in ["/repos/user/tool/releases/latest?key=1","/repos/user/../releases/latest",
        "/users/a/repos?type=all&per_page=100&page=1","/repos/user/tool/assets/1"]{
        assert!(endpoint(&format!("{base}{path}")).is_none())
    }
    assert!(endpoint("https://other.invalid/repos/user/repo/releases/latest").is_none());
    let url=format!("{base}/repos/user/tool/releases/latest");
    let mut reads=vec![];
    assert!(query(&url,|key|{reads.push(key.to_owned());Some(json!({"visibility":"private"}))}).is_none());
    assert_eq!(reads,["repos/user/tool"]);
    let (reply,next)=query(&url,|p|Some(if p=="repos/user/tool"{json!({"visibility":"public"})}
        else{json!({"tag_name":"v3","ignored":"omit","assets":[]})})).unwrap();
    assert_eq!(reply,json!({"tag_name":"v3","assets":[]}));
    assert!(!next)
}
#[test]
fn filters_pages(){
    let url="https://api.github.com/users/user/repos?type=owner&per_page=100&page=1";
    let mut rows=vec![json!({"private":true});100];
    rows[10]=json!({"private":false,"name":"shown"});
    let (reply,next)=query(url,|_|Some(json!(rows))).unwrap();
    assert!(next);
    assert_eq!(reply,json!([{"name":"shown","private":false}]))
}

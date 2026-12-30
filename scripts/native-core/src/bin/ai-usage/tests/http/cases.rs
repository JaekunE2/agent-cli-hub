use super::*;
#[tokio::test]
async fn changes(){
    let s=Server::start(false,false).await;
    let get=|p:&'static str|s.query(Method::GET,p,V::Null,200);
    assert_eq!(get("/api/usage").await["accounts"][0]["meters"][0]["usedPercent"],12.0);
    assert_eq!(get("/api/usage?noagy").await["accounts"],json!([]));
    assert_eq!(s.client.post(s.url.clone()+"/api/accounts").send().await.unwrap().status(),403);
    let body=json!({"type":"gemini","apiKey":"fixture-only","label":"test"});
    let a=s.query(Method::POST,"/api/accounts",body,201).await;
    assert_eq!(a["apiKey"],"••••");
    s.query(Method::DELETE,&format!("/api/accounts/{}",text(&a["id"])),V::Null,200).await;
    s.query(Method::PUT,"/api/memo",json!({"id":"agy-cli","memo":"note"}),200).await;
    assert_eq!(get("/api/usage").await["accounts"][0]["memo"],"note");
    let path=s.root.path().join("ai-usage/accounts.json");
    fs::write(&path,"{").unwrap();
    s.query(Method::PUT,"/api/settings",json!({"autoDetect":true}),400).await;
    assert_eq!(fs::read_to_string(path).unwrap(),"{");
    s.finish().await
}
#[tokio::test]
async fn share(){
    let s=Server::start(true,false).await;
    store::save(&s.root.path().join("ai-usage/accounts.json"),&json!({"autoDetect":true,
        "accounts":[{"type":"codex","authPath":"hidden","id":"private"}]})).unwrap();
    let a=s.query(Method::GET,"/api/accounts",V::Null,200).await;
    assert_eq!(a["detected"],json!([]));
    assert_eq!(a["accounts"],json!([]));
    assert_eq!(s.query(Method::GET,"/api/usage",V::Null,200).await["accounts"],json!([]));
    s.query(Method::POST,"/api/accounts",json!({"type":"gemini","keyPath":"hidden"}),400).await;
    s.finish().await
}

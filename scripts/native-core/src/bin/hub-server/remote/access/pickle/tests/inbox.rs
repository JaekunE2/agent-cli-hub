use super::*;
pub(super) async fn run(h:&Hub){
    assert_eq!(request(h,"tasks",None,None).await.status(),Code::UNAUTHORIZED);
    let key=auth::read().unwrap();
    let token=Some(key.as_str());
    let item=tasks::change(h,"add",&json!({"text":"example"})).unwrap();
    let list=value(request(h,"tasks",None,token).await).await;
    assert_eq!(list["tasks"][0]["id"],item["id"]);
    assert_eq!(list["next_poll_seconds"],30);
    let r=request(h,"t/P1/reply",Some(json!({"text":"result","status":"done"})),token).await;
    assert_eq!(value(r).await["status"],"done");
    let r=request(h,"mcp",Some(json!({"jsonrpc":"2.0","id":42,"method":"tools/list"})),token).await;
    assert!(rows(&value(r).await["result"]["tools"]).iter().any(|t|t["name"]=="reply_task"));
    assert_eq!(request(h,"sessions",None,token).await.status(),Code::FORBIDDEN);
    let cfg=json!({"publicUrl":"https://hub.invalid/pickle"});
    let link=assistant::test_manage(&cfg,&json!({"op":"link","name":"bird"})).unwrap();
    let endpoint=text(&link["webAddress"]).strip_prefix("https://hub.invalid/pickle/").unwrap();
    let v=assistant::test_manage(&cfg,&json!({"op":"queue","name":"bird","text":"request"})).unwrap();
    let page=request(h,endpoint,None,None).await;
    assert_eq!(page.status(),Code::OK);
    let body=json!({"id":v["id"],"text":"answer"});
    let mut headers=HeaderMap::new();
    headers.insert("content-type","application/x-www-form-urlencoded".parse().unwrap());
    assert!(assistant::serve(endpoint,&Method::POST,&headers,&body).is_ok());
    assert!(assistant::serve(endpoint,&Method::POST,&headers,&body).is_err());
    let item=assistant::test_manage(&cfg,&json!({"name":"bird","op":"result","id":v["id"]})).unwrap();
    assert_eq!(item["reply"],"answer");
    auth::rotate().unwrap();
    assert_eq!(request(h,"tasks",None,token).await.status(),Code::UNAUTHORIZED)
}

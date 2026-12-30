use super::*;
use axum::{http::Uri,routing::any};
#[tokio::test]
async fn only_current_failures_are_visible(){
    let socket=tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let mut s=site::parse("git@gitlab.com:group/app.git","gitlab.com").unwrap();
    s.api=format!("http://{}",socket.local_addr().unwrap());
    s.head="a".repeat(40);
    s.branch="main".into();
    let app=Router::new().fallback(any(|uri:Uri|async move{
        let head="a".repeat(40);
        match uri.path(){
            "/issues"=>json!([{"iid":2,"title":"sample"}]).to_string(),
            "/pipelines"=>json!([{"id":3,"sha":head,"ref":"main"}]).to_string(),
            "/pipelines/3/jobs"=>json!([
                {"id":4,"status":"failed","commit":{"id":head},"name":"test"},
                {"id":5,"status":"failed","commit":{"id":"other"},"name":"old"}]).to_string(),
            "/jobs/4/trace"=>"password=fixture\nglpat-fixture\n\u{1b}[31mtest failed".into(),
            _=>"[]".into()
        }
    }));
    let worker=tokio::spawn(async move{let _=axum::serve(socket,app).await;});
    let issues=fetch(&s,&json!({"action":"issues","query":"#2"}),"").await.unwrap();
    assert_eq!(issues["items"][0]["text"],"#2 sample");
    let jobs=fetch(&s,&json!({"action":"jobs"}),"").await.unwrap();
    assert_eq!(rows(&jobs["items"]).len(),1);
    let body=fetch(&s,&json!({"action":"trace","job":4}),"").await.unwrap();
    assert!(!body.to_string().contains("fixture"));
    assert!(text(&body["trace"]).ends_with("test failed"));
    assert!(fetch(&s,&json!({"action":"trace","job":5}),"").await.is_err());
    worker.abort()
}

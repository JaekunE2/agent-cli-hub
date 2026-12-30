use super::*;
use axum::{http::Uri,routing::any};
mod fixtures;
#[test]
fn rejects_unlisted_origins_and_unsafe_branches(){
    for url in ["https://other.test/org/repo","https://github.com/org/..","git@github.com:org/a/b",
        "https://github.com/org/a#b","https://user@github.com/org/a"]{
        assert!(site::parse(url,"gitlab.com").is_none());
    }
    let site=site::parse("git@gitlab.test:org/g/app.git","gitlab.test").unwrap();
    assert_eq!(site.repo,"org/g/app");
    assert!(action::validate("test","../dev","",&site,"").is_err());
    assert!(action::validate("test","main","",&site,"").is_ok());
}
#[tokio::test]
async fn local_only_ci_and_review(){
    let addr=tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let local=format!("http://{}",addr.local_addr().unwrap());
    let app=Router::new().fallback(any(|uri:Uri|async move{fixtures::read(uri)}));
    let listener=tokio::spawn(async move{let _=axum::serve(addr,app).await;});
    for lab in [false,true]{
        let url=if lab{"git@gitlab.com:org/repo.git"}else{"https://github.com/org/repo.git"};
        let mut s=site::parse(url,"gitlab.com").unwrap();
        s.api=local.clone();
        s.head="a".repeat(40);
        s.branch="feature".into();
        let r=checks::read(&s).await.unwrap();
        assert_eq!(r["pull"]["number"],8);
        assert_eq!(r["state"],"failed");
        if lab{assert_eq!(r["pull"]["mergedResult"],true)}
        else{assert_eq!(r["pull"]["review"],"approved")}
        let event=lookup::recent(&s,true).await.unwrap();
        assert_eq!(event.len(),1);
        let pull=lookup::open(&s).await.unwrap().unwrap();
        assert_eq!(pull["commit"],s.head);
        let submitted=client::create(&s,"/draft",json!({"title":"fixture"})).await.unwrap();
        assert_eq!(submitted["number"],8);
        assert!(client::all(&s,"/repeat","id").await.is_err());
        assert!(client::get(&s,"/redirect").await.is_err());
        if lab{
            s.head="b".repeat(40);
            assert_eq!(checks::read(&s).await.unwrap()["state"],"different-commit")
        }
    }
    listener.abort();
}

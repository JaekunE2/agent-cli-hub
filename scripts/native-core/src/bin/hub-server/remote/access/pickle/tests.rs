use super::*;
mod inbox;
mod actions;
#[path="tests/android.rs"]mod android_fixture;
mod quick;
fn hub()->Hub{
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).build().unwrap();
    let host=crate::host::Pty{pid:0,port:0,chat:false,approval:false,launch:false,schedule_launch:false,
        project:false,lifecycle:false,client,models:Default::default()};
    Hub{port:0,boot_ms:0,relay:Arc::default(),host:Arc::new(host),auth:Arc::new(crate::auth::Keys::synthetic()),
        bus:tokio::sync::broadcast::channel(8).0,dashboard:crate::dashboard::Service::synthetic(),
        stopping:Arc::default(),stop:watch::channel(false).0}
}
async fn request(h:&Hub,path:&str,body:Option<V>,token:Option<&str>)->Response{
    let mut x=HeaderMap::new();
    x.insert("content-type","application/json".parse().unwrap());
    if let Some(token)=token{
        x.insert("authorization",format!("Bearer {token}").parse().unwrap());
    }
    let m=if body.is_some(){Method::POST}else{Method::GET};
    public::serve(h.clone(),"https://hub.invalid".into(),"/pickle",m,format!("/pickle/{path}").parse().unwrap(),
        x,body.map_or_else(Bytes::new,|v|Bytes::from(v.to_string()))).await
}
async fn value(r:Response)->V{
    assert_eq!(r.status(),Code::OK);
    let b=axum::body::to_bytes(r.into_body(),1<<20).await.unwrap();
    serde_json::from_slice(&b).unwrap()
}
#[tokio::test]
async fn isolated_http_and_access(){
    let root=tempfile::tempdir().unwrap();
    *TEST_ROOT.lock().unwrap()=Some(root.path().into());
    let h=hub();
    inbox::run(&h).await;
    actions::run(&h).await;
    android_fixture::run(&h).await;
    quick::run(&h).await;
    TEST_ROOT.lock().unwrap().take();
}

use super::*;
#[path="android/agent.rs"]mod agent;
async fn local(h:&Hub,name:&str,b:Option<V>)->Response{
    let mut x=HeaderMap::new();
    x.insert("content-type","application/json".parse().unwrap());
    let uri=format!("/api/plugins/pickle/android/{name}").parse().unwrap();
    let m=if b.is_some(){Method::POST}else{Method::GET};
    android::local(h,&uri,m,&x,b.map_or_else(Bytes::new,|v|Bytes::from(v.to_string()))).await
}
pub(super) async fn run(h:&Hub){
    let app=Router::new().route("/api/chat",post(agent::ask))
        .route("/api/jobs",get(||async{Json(json!({"busy":null}))}))
        .route("/api/info",get(||async{Json(json!({"foreground":"demo","w":100,"h":100}))}))
        .route("/api/ui",get(||async{Json(json!({"elements":[{"i":1,"text":"설정","x":20,"y":50,"bounds":[0,0,100,100],"clickable":true}]}))}))
        .route("/api/tap",post(|Json(b):Json<V>|async move{Json(json!({"ok":b==json!({"x":20,"y":50})}))}));
    let sock=TcpListener::bind(("127.0.0.1",0)).await.unwrap();
    let addr=sock.local_addr().unwrap();
    let (tx,rx)=tokio::sync::oneshot::channel::<()>();
    let task=tokio::spawn(async move{axum::serve(sock,app).with_graceful_shutdown(async{let _=rx.await;}).await.unwrap()});
    let saved=file("override.json").unwrap();
    let mut cfg=saved.read().unwrap().unwrap();
    cfg["android"]=json!({"target":addr,"token":"synthetic-device-identity"});
    cfg["android"]["agent"]=json!({"backend":"fake","backends":{"fake":{
        "url":format!("http://{addr}"),"kind":"ollama","model":"mock"}}});
    saved.save(&cfg).unwrap();
    let list=value(local(h,"devices",None).await).await;
    assert!(!list.to_string().contains("synthetic-device"));
    assert_eq!(local(h,"api/info",None).await.status(),Code::FORBIDDEN);
    let mut b=json!({"id":"device","stamp":list["devices"][0]["stamp"],"scope":"local","confirm":true});
    value(local(h,"approve",Some(b.clone())).await).await;
    let key=auth::read().unwrap();
    assert_eq!(request(h,"android/api/info",None,Some(&key)).await.status(),Code::FORBIDDEN);
    assert_eq!(value(local(h,"api/ui?compact=1",None).await).await["elements"][0]["t"],"설정");
    assert_eq!(value(local(h,"api/tap",Some(json!({"i":1}))).await).await["ok"],true);
    agent::run(h).await;
    b["scope"]="off".into();
    value(local(h,"approve",Some(b)).await).await;
    assert_eq!(local(h,"api/info",None).await.status(),Code::FORBIDDEN);
    let _=tx.send(());
    task.await.unwrap();
}

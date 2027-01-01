use super::*;
use std::{env,fs,process::Command,sync::Arc};
use axum::routing::{get,post};

pub(super) async fn hub(sent:Arc<Mutex<Vec<V>>>)->Hub{
    let app=axum::Router::new()
        .route("/info",get(||async{Json(json!({"pid":42,"runtime":"rust","terms":[term()],"display":true}))}))
        .route("/chat-input",post(move|Json(v):Json<V>|async move{
            sent.lock().unwrap().push(v);
            Json(json!({"ok":true}))
        }));
    let listener=tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port=listener.local_addr().unwrap().port();
    tokio::spawn(async move{axum::serve(listener,app).await.unwrap()});
    let client=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).build().unwrap();
    let host=crate::host::Pty{pid:42,port,chat:true,approval:false,launch:false,schedule_launch:false,
        project:false,lifecycle:false,client,models:Default::default()};
    Hub{port:0,boot_ms:0,relay:Arc::default(),host:Arc::new(host),auth:Arc::new(crate::auth::Keys::synthetic()),
        bus:tokio::sync::broadcast::channel(8).0,dashboard:crate::dashboard::Service::synthetic(),
        stopping:Arc::default(),stop:tokio::sync::watch::channel(false).0}
}

// Receipt persistence must only touch this subprocess's empty home.
#[tokio::test]
async fn mock_phone_and_pty(){
    let key="HUB_TEST_REPLY_DIR";
    let Ok(dir)=env::var(key)else{
        let root=tempfile::tempdir().unwrap();
        fs::write(root.path().join("reply-fixture"),"test").unwrap();
        let mut cmd=Command::new(env::current_exe().unwrap());
        cmd.args(["--exact","push::replies::tests::loopback::mock_phone_and_pty","--nocapture"]).current_dir(root.path());
        for k in [key,"USERPROFILE","HOME","TEMP","TMP","APPDATA","LOCALAPPDATA","CODEX_HOME","CLAUDE_CONFIG_DIR"]{
            cmd.env(k,root.path());
        }
        assert!(cmd.status().unwrap().success()&&root.path().join("done").is_file());
        return
    };
    assert_eq!(env::current_dir().unwrap(),std::path::Path::new(&dir));
    assert_eq!(fs::read("reply-fixture").unwrap(),b"test");
    assert!(!std::path::Path::new("data").exists());
    scenario::run().await;
    fs::write("done","ok").unwrap();
}

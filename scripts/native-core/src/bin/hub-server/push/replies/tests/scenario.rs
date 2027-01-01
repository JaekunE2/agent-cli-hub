use super::*;
use std::sync::Arc;
use base64::{Engine,engine::general_purpose::STANDARD};

pub(super) async fn run(){
    let sent=Arc::new(Mutex::new(Vec::new()));
    let h=loopback::hub(sent.clone()).await;
    let s=Service::open(std::env::current_dir().unwrap().join("push.json")).unwrap();
    let a=device();
    let mut b=device();
    b["endpoint"]="https://fcm.googleapis.com/test-device-2".into();
    for sub in [&a,&b]{s.data.lock().unwrap().change(sub,true).unwrap()}
    assert!(INSTANCE.set(s).is_ok());
    let s=INSTANCE.get().unwrap();
    let grant=|sub:&V|json!({"action":"allow-replies","subscription":sub,"confirmed":true});
    let mut msg=json!({"role":"readonly","method":"POST","deviceId":"phone",
        "headers":{"content-type":"application/json"},"body":STANDARD.encode(grant(&a).to_string())});
    assert_eq!(api::remote(&h,&msg).await.0,Code::FORBIDDEN);
    msg["role"]="full".into();
    assert_eq!(api::remote(&h,&msg).await.0,Code::FORBIDDEN);
    let mut headers=HeaderMap::new();
    headers.insert("content-type","application/json".parse().unwrap());
    headers.insert("cookie","synthetic".parse().unwrap());
    let send=async |v:V| {
        let data=v.to_string();
        api::gate(&h,&headers,data.as_bytes(),&||Some(u64::MAX)).await.0
    };
    let id=||s.data.lock().unwrap().grants.notices(&event(),&[term()],now())[text(&a["endpoint"])].0.clone();
    assert_eq!(send(reply("missing",&a)).await,Code::FORBIDDEN);
    assert_eq!(send(grant(&a)).await,Code::OK);
    let v=reply(&id(),&a);
    assert_eq!(send(json!({"action":"revoke-replies","subscription":a})).await,Code::OK);
    assert_eq!(send(v).await,Code::FORBIDDEN);
    for sub in [&a,&b]{assert_eq!(send(grant(sub)).await,Code::OK)}
    let key=id();
    let v=reply(&key,&a);
    for (k,value) in [("confirmed",json!(false)),("text",json!("/unsafe")),("keys",json!(["enter"])),
        ("target",json!("term:8")),("replyId",json!("unknown"))]{
        let mut bad=v.clone();bad[k]=value;
        assert!(!send(bad).await.is_success());
    }
    assert!(sent.lock().unwrap().is_empty());
    let (x,y,z)=tokio::join!(send(v.clone()),send(v),send(reply(&key,&b)));
    assert_eq!([x,y,z].iter().filter(|s|s.is_success()).count(),1);
    let calls=sent.lock().unwrap();
    assert_eq!(calls.len(),1);
    assert!(calls[0]["op"]=="send"&&calls[0]["request"]["text"]=="한 번만");
}

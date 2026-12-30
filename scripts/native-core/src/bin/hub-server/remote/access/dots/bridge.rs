use super::*;
use std::sync::atomic::{AtomicU16,Ordering};
mod protocol;
mod tools;
mod chat;
static CURRENT:AtomicU16=AtomicU16::new(0);
pub(super) fn info()->V{
    let p=CURRENT.load(Ordering::Acquire);
    json!({"ok":p>0,"port":p,"url":format!("http://127.0.0.1:{p}"),"listening":p>0,"requiresAuth":true})
}
pub(in crate::remote::access) fn start(h:Hub){
    if h.port!=7777{return}
    let Ok(cfg)=servers::config()else{return};
    if cfg["dots"]==false||cfg["dotsBridge"]==false{return}
    let raw=cfg["dotsPort"].as_str().map(str::to_string)
        .or_else(||cfg["dotsPort"].as_u64().map(|n|n.to_string())).or_else(||env::var("DOTS_PORT").ok());
    let Ok(p)=raw.as_deref().unwrap_or("7794").parse::<u16>()else{return};
    if p<1024||matches!(p,7777|7779|7792|7795|7796){return}
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let Ok(l)=TcpListener::bind(("127.0.0.1",p)).await else{return};
        if *stop.borrow(){return}
        let r=Router::new().fallback(protocol::serve).with_state((h,p));
        CURRENT.store(p,Ordering::Release);
        let _=axum::serve(l,r).with_graceful_shutdown(async move{let _=stop.changed().await;}).await;
        CURRENT.store(0,Ordering::Release);
    });
}
fn authorize(x:&HeaderMap,p:u16,key:&str)->bool{
    if !sessions::local(x)||x.contains_key("origin")||x.contains_key("sec-fetch-site")||
        x.keys().any(|k|k.as_str().starts_with("tailscale-")||k.as_str().starts_with("x-forwarded-")||k=="forwarded"){return false}
    let host=header(x,"host");
    if host!=format!("127.0.0.1:{p}")&&host!=format!("localhost:{p}"){return false}
    match (x.contains_key("x-token"),x.contains_key("authorization")){
        (true,false)=>eq(header(x,"x-token"),key),
        (false,true)=>header(x,"authorization").strip_prefix("Bearer ").is_some_and(|s|eq(s,key)),
        _=>false
    }
}
#[cfg(test)]
#[test]
fn only_local_non_browser_with_single_credential(){
    let mut x=HeaderMap::new();
    x.insert("host","127.0.0.1:7794".parse().unwrap());
    assert!(!authorize(&x,7794,"fake"));
    x.insert("x-token","fake".parse().unwrap());
    assert!(authorize(&x,7794,"fake"));
    assert!(!authorize(&x,7793,"fake"));
    for key in ["origin","authorization","x-forwarded-for","sec-fetch-site","cf-connecting-ip"]{
        x.insert(key,"other".parse().unwrap());
        assert!(!authorize(&x,7794,"fake"));
        x.remove(key);
    }
}

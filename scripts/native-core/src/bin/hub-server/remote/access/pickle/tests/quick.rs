use super::*;
pub(super) async fn run(h:&Hub){
    let g=Gate::new(h.clone(),Mode::Quick,"https://fixture.invalid".into()).unwrap();
    let mut x=HeaderMap::new();
    x.insert("host","fixture.invalid".parse().unwrap());
    let login="/unlock".parse::<Uri>().unwrap();
    let code=g.auth.lock().unwrap().code.clone();
    let b=Bytes::from(format!("code={code}"));
    let check=|x|gate::test_serve(State(g.clone()),Method::POST,login.clone(),x,b.clone());
    assert_eq!(check(x.clone()).await.status(),Code::FORBIDDEN);
    x.insert("origin","https://fixture.invalid".parse().unwrap());
    assert_eq!(check(x.clone()).await.status(),Code::FORBIDDEN);
    g.auth.lock().unwrap().ready=true;
    let r=check(x.clone()).await;
    assert_eq!(r.status(),Code::SEE_OTHER);
    let cookie=header(r.headers(),"set-cookie");
    assert!(cookie.contains("HttpOnly")&&cookie.contains("Secure")&&cookie.contains("SameSite=Strict"));
    assert!(!cookie.contains(&h.auth.token));
    assert_eq!(check(x.clone()).await.status(),Code::FORBIDDEN);
    g.shutdown();
    assert_eq!(check(x).await.status(),Code::FORBIDDEN)
}

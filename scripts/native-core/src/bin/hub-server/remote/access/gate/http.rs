use super::*;
pub(in crate::remote::access) async fn serve(State(g):State<Arc<Gate>>,m:Method,uri:Uri,h:HeaderMap,b:Bytes)->Response{
    let path=uri.path_and_query().map(|p|p.as_str()).unwrap_or("");
    if g.mode==Mode::Bridge&&(uri.path()=="/pickle"||uri.path().starts_with("/pickle/")){
        let origin=g.auth.lock().unwrap().origin.clone();
        if g.stopped()||origin!=format!("https://{}",header(&h,"host")){return Code::FORBIDDEN.into_response()}
        return pickle::bridge(g.h.clone(),origin,m,uri,h,b).await
    }
    if path.len()>8192||!g.valid(&h,&uri,m!=Method::GET){return Code::FORBIDDEN.into_response()}
    {
        let mut auth=g.auth.lock().unwrap();
        if !auth.allowed(&h){
            return auth.challenge(&g,&m,&uri,&b)
        }
    }
    if path.starts_with("/api/remote")||path.starts_with("/api/dots/relay/funnel")||
        path.starts_with("/api/gpu/servers"){return Code::FORBIDDEN.into_response()}
    if m==Method::POST&&uri.path()=="/api/plugins/mobile-web/push"{
        let Some(_lease)=crate::activity::begin(&g.h,"원격 요청")else{return Code::SERVICE_UNAVAILABLE.into_response()};
        let check=||{
            let auth=g.auth.lock().ok()?;
            (!g.stopped()&&auth.allowed(&h)).then_some(auth.expires.unwrap_or(u64::MAX))
        };
        if check().is_none(){return Code::FORBIDDEN.into_response()}
        let out=crate::push::gate(&g.h,&h,&b,&check).await;
        if check().is_none(){return Code::FORBIDDEN.into_response()}
        return secure(out.into_response())
    }
    let msg=json!({"type":"http_req","reqId":"gate","role":"full","method":m.as_str(),"path":path,
        "headers":{"if-none-match":header(&h,"if-none-match"),"content-type":header(&h,"content-type")},
        "body":STANDARD.encode(&b)});
    if g.stopped(){return Code::FORBIDDEN.into_response()}
    let raw=crate::relay::proxy_request(g.h.clone(),msg).await;
    if g.stopped(){return Code::FORBIDDEN.into_response()}
    decode(&raw).unwrap_or_else(||Code::BAD_GATEWAY.into_response())
}
fn decode(raw:&str)->Option<Response>{
    let m:V=serde_json::from_str(raw).ok()?;
    let status=Code::from_u16(m["status"].as_u64()?.try_into().ok()?).ok()?;
    let body=STANDARD.decode(m["body"].as_str()?).ok()?;
    let mut out=(status,body).into_response();
    let h=out.headers_mut();
    for key in ["content-type","content-disposition","content-encoding","etag","content-range","accept-ranges","content-security-policy"]{
        if let Some(v)=m["headers"][key].as_str(){h.insert(key,v.parse().ok()?);}
    }
    Some(secure(out))
}
fn secure(mut out:Response)->Response{
    let h=out.headers_mut();
    for (k,v) in [("cache-control","private, no-store"),("referrer-policy","no-referrer"),
        ("x-frame-options","SAMEORIGIN"),("x-content-type-options","nosniff")]{h.insert(k,axum::http::HeaderValue::from_static(v));}
    out
}
pub(super) async fn upload(State(g):State<Arc<Gate>>,u:Uri,x:HeaderMap,b:axum::body::Body)->Response{
    let origin=g.auth.lock().unwrap().origin.clone();
    if g.stopped()||!pickle::active(7792)||origin!=format!("https://{}",header(&x,"host")){return Code::FORBIDDEN.into_response()}
    pickle::public_upload(g.h.clone(),origin,"/pickle",u,x,b).await
}

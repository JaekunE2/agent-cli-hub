use super::*;
mod mcp;
pub(super) async fn serve(State((h,p)):State<(Hub,u16)>,m:Method,u:Uri,x:HeaderMap,b:Bytes)->Response{
    if *h.stop.borrow()||h.port!=7777||!authorize(&x,p,&h.auth.token){return Code::FORBIDDEN.into_response()}
    if u.scheme().is_some()||u.authority().is_some()||u.path().contains('%'){return Code::BAD_REQUEST.into_response()}
    let path=u.path();
    if m==Method::GET&&matches!(path,"/"|"/guide.txt"|"/llms.txt"){
        return ([("cache-control","no-store")],GUIDE).into_response()
    }
    if path=="/mcp"&&m==Method::DELETE{return Code::NO_CONTENT.into_response()}
    let body=match m{
        Method::GET=>Query::<HashMap<String,String>>::try_from_uri(&u).ok().map(|v|json!(v.0)),
        Method::POST if header(&x,"content-type").split(';').next()==Some("application/json")=>serde_json::from_slice(&b).ok(),
        _=>return Code::METHOD_NOT_ALLOWED.into_response()
    };
    let Some(body)=body.filter(V::is_object)else{return Code::BAD_REQUEST.into_response()};
    if path=="/mcp"&&m==Method::POST&&body["method"]=="notifications/initialized"{return Code::ACCEPTED.into_response()}
    let result=tokio::task::spawn_blocking(move||{
        let op=match (m,u.path()){
            (Method::GET,"/health")=>"health",
            (Method::GET,"/sessions")=>"sessions",
            (Method::GET,"/read")=>"read",
            (Method::GET,"/messages")=>"messages",
            (Method::POST,"/dispatch")=>"dispatch",
            (Method::POST,"/send")=>"send",
            (Method::POST,"/decide")=>"decide",
            (Method::POST,"/ask")=>"ask",
            (Method::POST,"/mcp")=>return mcp::run(&h,&body),
            _=>return Err(MISSING)
        };
        tools::call(&h,op,&body)
    }).await.unwrap_or(Err(IO));
    let mut out=match result{
        Ok(v) if v["pending"]==true=>(Code::ACCEPTED,Json(v)).into_response(),
        Ok(v)=>Json(v).into_response(),Err(e)=>error(e).into_response()
    };
    out.headers_mut().insert("cache-control","private, no-store".parse().unwrap());
    out
}

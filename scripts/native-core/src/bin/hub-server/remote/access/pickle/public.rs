use super::*;
mod login;
mod mcp;
pub(super) mod page;
mod route;
fn parse(h:&HeaderMap,b:&[u8])->Result<V>{
    if b.is_empty(){return Ok(json!({}))}
    let kind=header(h,"content-type").split(';').next().unwrap_or("").trim();
    if kind=="application/json"{return serde_json::from_slice(b).map_err(|_|INVALID)}
    if kind=="application/x-www-form-urlencoded"{
        let mut u=reqwest::Url::parse("http://localhost/").map_err(|_|IO)?;
        u.set_query(Some(std::str::from_utf8(b).map_err(|_|INVALID)?));
        let parsed:HashMap<String,String>=u.query_pairs().into_owned().collect();
        return Ok(json!(parsed))
    }
    Err(INVALID)
}
pub(super) async fn serve(h:Hub,origin:String,prefix:&'static str,m:Method,uri:Uri,x:HeaderMap,b:Bytes)->Response{
    if b.len()>262144||uri.to_string().len()>4096||!matches!(m,Method::GET|Method::POST|Method::HEAD|Method::DELETE)||
       uri.scheme().is_some()||uri.authority().is_some()||uri.path().contains(['%','\\','#'])||
       uri.path().contains("//")||uri.path().split('/').any(|p|matches!(p,"."|".."))||
       (x.contains_key("origin")&&header(&x,"origin")!=origin)||
       (matches!(m,Method::POST|Method::DELETE)&&header(&x,"sec-fetch-site")=="cross-site"){
        return respond(Err(DENY))
    }
    let task=tokio::task::spawn_blocking(move||{
        let path=uri.path().strip_prefix(prefix).ok_or(ABSENT)?;
        if !path.is_empty()&&!path.starts_with('/'){return Err(ABSENT)}
        let path=path.trim_matches('/');
        let body=parse(&x,&b)?;
        if path.starts_with("assistant/"){return assistant::serve(path,&m,&x,&body)}
        if matches!(path,"login"|"logout"){return login::run(&x,&m,path,&body,&origin,prefix)}
        let (first,rest)=path.split_once('/').unwrap_or((path,""));
        let secret=auth::verify(&x,first)?;
        let root=if secret{format!("{prefix}/{first}")}else{prefix.into()};
        let op=if secret{rest}else{path};
        if op=="mcp"{
            if x.contains_key("origin"){return Err(DENY)}
            if m==Method::DELETE{return Ok(Code::NO_CONTENT.into_response())}
            if m!=Method::POST||!header(&x,"content-type").starts_with("application/json"){return Err(DENY)}
            return mcp::answer(&h,&root,&body)
        }
        if m==Method::DELETE{return Err(DENY)}
        if m==Method::GET{
            if let Some(path)=op.strip_prefix("f/"){return files::send(path,header(&x,"range"))}
            if op=="files"{return Ok(respond(Ok(json!({"files":files::list(Some(&root),None)?,"upload":format!("{root}/upload")}))))}
        }
        let raw=header(&x,"accept").contains("json")||header(&x,"content-type").contains("json");
        let args=Query::<HashMap<String,String>>::try_from_uri(&uri).map_err(|_|INVALID)?.0;
        route::run(h,&m,op,&root,&body,raw,args)
    });
    match task.await.unwrap_or(Err(IO)){Ok(r)=>r,Err(e)=>respond(Err(e))}
}

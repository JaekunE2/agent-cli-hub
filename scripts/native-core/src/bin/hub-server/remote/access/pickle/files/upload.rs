use super::*;
use axum::body::{Body,to_bytes};
static ADMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
pub(in crate::remote::access::pickle) async fn local_upload(State(h):State<Hub>,uri:Uri,x:HeaderMap,body:Body)->Response{
    if !super::super::super::local(&h,&x){return respond(Err(NO))}
    receive(h,None,uri,x,body).await
}
pub(in crate::remote::access) async fn public_upload(h:Hub,origin:String,prefix:&str,uri:Uri,x:HeaderMap,body:Body)->Response{
    if uri.scheme().is_some()||uri.authority().is_some()||uri.path().contains("//")||
        x.contains_key("origin")&&header(&x,"origin")!=origin||header(&x,"sec-fetch-site")=="cross-site"{return respond(Err(DENY))}
    let Some(path)=uri.path().strip_prefix(prefix).and_then(|s|s.strip_suffix("/upload"))else{return respond(Err(ABSENT))};
    let key=path.trim_start_matches('/').to_owned();
    let headers=x.clone();
    let check=tokio::task::spawn_blocking(move||auth::verify(&headers,&key)).await.unwrap_or(Err(IO));
    let base=match check{
        Ok(true)=>format!("{prefix}{path}"),
        Ok(false) if path.is_empty()=>prefix.to_owned(),
        Ok(false)=>return respond(Err(DENY)),
        Err(e)=>return respond(Err(e)),
    };
    receive(h,Some(base),uri,x,body).await
}
async fn receive(h:Hub,base:Option<String>,uri:Uri,x:HeaderMap,body:Body)->Response{
    let Ok(permit)=ADMIT.try_acquire()else{return Code::TOO_MANY_REQUESTS.into_response()};
    let Ok(Query(args))=Query::<HashMap<String,String>>::try_from_uri(&uri)else{return respond(Err(INVALID))};
    let Ok(Ok(raw))=tokio::time::timeout(Duration::from_secs(180),to_bytes(body,70<<20)).await else{return respond(Err(FULL))};
    let redirect=base.as_ref().filter(|_|header(&x,"content-type").starts_with("multipart/form-data")&&!header(&x,"accept").contains("json")).map(|b|format!("{b}/files"));
    let res=tokio::task::spawn_blocking(move||{
        let _permit=permit;
        decode(&h,base.as_deref(),header(&x,"content-type"),header(&x,"x-filename"),args,&raw)
    }).await.unwrap_or(Err(IO));
    match (res,redirect){
        (Ok(_),Some(dst))=>(Code::SEE_OTHER,[("location",dst.as_str()),("referrer-policy","no-referrer"),("cache-control","no-store")]).into_response(),
        (r,_)=>respond(r),
    }
}
fn decode(h:&Hub,base:Option<&str>,mime:&str,filename:&str,mut args:HashMap<String,String>,raw:&[u8])->Result<V>{
    if mime.starts_with("multipart/form-data"){
        let (v,data)=form::decode(raw,mime)?;
        return store(h,&v,data,base)
    }
    if mime.starts_with("application/json")&&!args.contains_key("name"){
        let v:V=serde_json::from_slice(raw).map_err(|_|INVALID)?;
        let data=STANDARD.decode(v["data"].as_str().ok_or(INVALID)?).map_err(|_|INVALID)?;
        return store(h,&v,&data,base)
    }
    if !args.contains_key("name")&&!filename.is_empty(){args.insert("name".into(),filename.into());}
    store(h,&json!(args),raw,base)
}

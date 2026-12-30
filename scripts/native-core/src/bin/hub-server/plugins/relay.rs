use super::*;
pub(crate) mod assets;
use base64::{Engine,engine::general_purpose::STANDARD};
use axum::{body::{Body,to_bytes},http::Uri,extract::Request,response::IntoResponse};
pub(crate) fn state(full:bool)->V{
    let mut v=crate::web::mobile::state(false);
    v["nativeWebApps"]=json!(true);
    if full{
        v["webApps"]=json!(webapps::remote());
        if drives::enabled(){
            drives::state(&mut v);
            if let Some(rows)=v["drives"].as_array_mut(){for r in rows{r["local"]=V::Null}}
        }
        if catalog::enabled("requests"){v["requestsInbox"]=requests::status()}
    }
    v
}
pub(crate) async fn read(h:Hub,m:&V)->std::result::Result<(u16,String),u16>{
    let path=text(&m["path"]);
    if m["role"]!="full"||m["method"]!="GET"||path.len()>8192||path.contains(['\\','#']){return Err(403)}
    let uri=path.parse::<Uri>().map_err(|_|400u16)?;
    let Query(q)=Query::<Params>::try_from_uri(&uri).map_err(|_|400u16)?;
    let response=if uri.path()=="/api/webapps"{
        Json(webapps::remote_list()).into_response()
    }else if uri.path()=="/api/plugins/requests"{
        let mut data=task(move||requests::read(&q,false)).await.map_err(|e|e.0.as_u16())?;
        redact(&mut data,&h.auth.token);
        Json(data).into_response()
    }else{
        let op=uri.path().strip_prefix("/api/netdrive/").ok_or(403u16)?;
        if !matches!(op,"list"|"search"|"file"){return Err(403)}
        drives::remote(op,q,Request::new(Body::empty()),true).await.map_err(|e|e.0.as_u16())?
    };
    let mut headers=json!({"x-content-type-options":"nosniff","cache-control":"no-store"});
    for k in ["content-type","content-disposition"]{
        if let Some(v)=response.headers().get(k).and_then(|x|x.to_str().ok()){headers[k]=json!(v)}
    }
    let buf=to_bytes(response.into_body(),4*1024*1024).await.map_err(|_|413u16)?;
    Ok((200,json!({"type":"http_res","reqId":m["reqId"],"status":200,"headers":headers,
        "body":STANDARD.encode(buf)}).to_string()))
}
fn redact(v:&mut V,key:&str){
    match v{
        V::String(s)=>*s=crate::redaction::clean(s,key),
        V::Array(rows)=>for r in rows{redact(r,key)},
        V::Object(map)=>for r in map.values_mut(){redact(r,key)},
        _=>()
    }
}

use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
pub(crate) async fn remote(h:Hub,m:&V)->std::result::Result<(u16,String),u16>{
    if m["role"]!="full"{return Err(403)}
    let path=text(&m["path"]);
    if path.len()>8192||path.contains(['\\','#']){return Err(400)}
    let uri=path.parse::<axum::http::Uri>().map_err(|_|400u16)?;
    let save=m["method"]=="POST";
    let head=m["method"]=="HEAD";
    if m["method"]!="GET"&&!head&&!save{return Err(405)}
    let q=if save{
        let b=STANDARD.decode(text(&m["body"])).map_err(|_|400u16)?;
        if b.len()>4*MIB{return Err(413)}
        serde_json::from_slice(&b).map_err(|_|400u16)?
    }else{
        let Query(q)=Query::<HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
        json!(q)
    };
    let mut input=HeaderMap::new();
    if let Some(range)=m["headers"].as_object().and_then(|o|o.iter().find(|(k,_)|k.eq_ignore_ascii_case("range"))){
        input.insert("range",text(range.1).parse().map_err(|_|400u16)?);
    }
    let res=if uri.path().starts_with("/api/artifact"){
        let Query(query)=Query::<HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
        crate::store::artifacts::remote::request(h,uri.path(),query,save.then_some(q),input)
            .await.unwrap_or_else(IntoResponse::into_response)
    }else{dispatch::serve(h,uri.path(),q,input,true,save).await};
    let status=res.status().as_u16();
    let mut headers=json!({});
    for (name,value) in res.headers(){
        if let Ok(v)=value.to_str(){headers[name.as_str()]=json!(v)}
    }
    let bytes=if head{String::new()}else{
        STANDARD.encode(axum::body::to_bytes(res.into_body(),4*MIB).await.map_err(|_|413u16)?)
    };
    Ok((status,json!({"type":"http_res","reqId":m["reqId"],"status":status,"headers":headers,"body":bytes}).to_string()))
}

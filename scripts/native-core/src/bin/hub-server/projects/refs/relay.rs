use super::*;
pub(in crate::projects::refs) const WIRE:usize=6*1024*1024;
pub(crate) async fn remote(h:Hub,m:&V)->std::result::Result<(u16,String),u16>{
    if m["role"]!="full"{return Err(403)}
    let path=s(&m["path"]);
    if path.len()>8192||path.contains(['\\','#']){return Err(400)}
    let uri=path.parse::<axum::http::Uri>().map_err(|_|400u16)?;
    let method=s(&m["method"]);
    let body=match (uri.path(),method){
        ("/api/projects/refs/file"|"/api/projects/refs","GET"|"HEAD")=>{
            let Query(q)=Query::<Params>::try_from_uri(&uri).map_err(|_|400u16)?;
            json!(q)
        }
        ("/api/projects/refs","POST"|"DELETE")|("/api/projects/contract","POST")=>{
            let raw=s(&m["body"]);
            if raw.len()>8*1024*1024{return Err(413)}
            let bytes=STANDARD.decode(raw).map_err(|_|400u16)?;
            if bytes.len()>WIRE{return Err(413)}
            serde_json::from_slice(&bytes).map_err(|_|400u16)?
        }
        _=>return Err(405)
    };
    let response=dispatch(h,uri.path(),method,body,true).await;
    let status=response.status().as_u16();
    let mut headers=json!({});
    for (k,v) in response.headers(){if let Ok(v)=v.to_str(){headers[k.as_str()]=json!(v)}}
    let body=if method=="HEAD"{String::new()}else{
        STANDARD.encode(axum::body::to_bytes(response.into_body(),4*1024*1024).await.map_err(|_|413u16)?)
    };
    Ok((status,json!({"type":"http_res","reqId":m["reqId"],"status":status,"headers":headers,"body":body}).to_string()))
}

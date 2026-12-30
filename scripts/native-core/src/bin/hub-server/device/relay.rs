use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
use axum::http::Uri;
fn header<'a>(m:&'a V,name:&str)->Option<&'a str>{
    let mut hit=m["headers"].as_object()?.iter().filter(|(k,_)|k.eq_ignore_ascii_case(name));
    let value=hit.next()?.1.as_str()?;
    hit.next().is_none().then_some(value)
}
pub(crate) async fn handle(m:&V)->std::result::Result<(u16,String),u16>{
    if m["role"]!="full"||header(m,"sec-fetch-site")==Some("cross-site"){return Err(403)}
    let path=m["path"].as_str().filter(|p|p.len()<=1024).ok_or(400u16)?;
    let uri=path.parse::<Uri>().map_err(|_|400u16)?;
    let hud=uri.path()=="/api/hud-control";
    let b=match m["method"].as_str(){
        Some("GET") if !hud=>{
            let Query(q)=Query::<HashMap<String,String>>::try_from_uri(&uri).map_err(|_|400u16)?;
            get_body(q.contains_key("screen"),header(m,"x-device-session"))
        }
        Some("POST")=>{
            let mime=header(m,"content-type").and_then(|s|s.split(';').next()).unwrap_or("");
            if !mime.trim().eq_ignore_ascii_case("application/json"){return Err(415)}
            let limit=if hud{52*1024}else{1024};
            let raw=m["body"].as_str().ok_or(400u16)?;
            if raw.len()>limit*2{return Err(413)}
            let bytes=STANDARD.decode(raw).map_err(|_|400u16)?;
            if bytes.len()>limit{return Err(413)}
            let b=serde_json::from_slice(&bytes).map_err(|_|400u16)?;
            if !hud&&!valid(&b){return Err(400)}
            b
        }
        _=>return Err(405)
    };
    let (status,mime,body)=match run(hud,true,b).await{
        Ok(Reply::Png(p))=>(200,"image/png",p),
        Ok(Reply::Data(v))=>(200,"application/json",v.to_string().into_bytes()),
        Err((code,msg))=>(code.as_u16(),"application/json",json!({"error":msg}).to_string().into_bytes())
    };
    Ok((status,json!({"type":"http_res","reqId":m["reqId"],"status":status,"headers":{
        "content-type":mime,"cache-control":"private, no-store"},"body":STANDARD.encode(body)}).to_string()))
}

use super::*;
use axum::{body::Bytes,extract::Query,response::{Response,IntoResponse}};
use base64::{Engine,engine::general_purpose::STANDARD};
type Params=std::collections::HashMap<String,String>;
static GATE:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(1);
async fn convert(q:Params,src:Bytes,max:usize)->Result<(String,Vec<u8>)>{
    if !matches!(q.get("op").map(String::as_str),Some("run"|"organize"))||src.is_empty(){return Err(BAD)}
    if src.len()>max{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    let permit=GATE.try_acquire().map_err(|_|CONFLICT)?;
    tokio::task::spawn_blocking(move||{
        let _single=permit;
        if q["op"]=="organize"{return organize::convert(&src,max)}
        files::run(&json!(q),&src,max)
    }).await.map_err(|_|IO)?
}
fn headers(ext:&str)->[(&'static str,&str);5]{
    [("content-type","application/octet-stream"),("content-disposition","attachment"),
        ("cache-control","no-store"),("x-content-type-options","nosniff"),("x-output-format",ext)]
}
pub(crate) async fn local(h:HeaderMap,Query(q):Query<Params>,src:Bytes)->Response{
    if !sessions::local(&h)||!h.get("x-hub-convert").is_some_and(|v|v=="1"){return error(StatusCode::FORBIDDEN).into_response()}
    match convert(q,src,CAP).await{
        Ok((ext,out))=>(headers(&ext),out).into_response(),
        Err(e)=>error(e).into_response()
    }
}
pub(crate) async fn remote(m:&V,uri:&axum::http::Uri)->Result<String>{
    if m["role"]!="full"||m["headers"]["x-hub-convert"]!="1"{return Err(StatusCode::FORBIDDEN)}
    let Query(q)=Query::<Params>::try_from_uri(uri).map_err(|_|BAD)?;
    let raw=text(&m["body"]);
    if raw.len()>2796204{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    let src=STANDARD.decode(raw).map_err(|_|BAD)?;
    if src.len()>2097152{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    let (ext,bytes)=convert(q,src.into(),8388608).await?;
    let h=headers(&ext).into_iter().collect::<std::collections::BTreeMap<_,_>>();
    Ok(json!({"type":"http_res","reqId":m["reqId"],"status":200,"headers":h,
        "body":STANDARD.encode(bytes)}).to_string())
}

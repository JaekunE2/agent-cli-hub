use super::*;
pub(super) mod actions;

fn unavailable()->Reply{error(Code::SERVICE_UNAVAILABLE,"push-unavailable")}
fn key()->Reply{
    match INSTANCE.get(){
        Some(s)=>ok(json!({"publicKey":s.signer.public})),
        None=>unavailable()
    }
}
pub(crate) async fn get(headers:HeaderMap)->Reply{
    if !crate::sessions::local(&headers){return error(Code::FORBIDDEN,"auth")}
    key()
}
pub(crate) async fn post(headers:HeaderMap,body:Bytes)->Reply{
    if !crate::sessions::local(&headers)||!headers.get("x-token").is_some_and(|h|!h.is_empty())||
        !headers.get("content-type").and_then(|v|v.to_str().ok()).is_some_and(is_json){
        return error(Code::FORBIDDEN,"auth")
    }
    run(&body).await
}
fn is_json(mime:&str)->bool{
    mime.split(';').next().is_some_and(|s|s.trim().eq_ignore_ascii_case("application/json"))
}
pub(crate) async fn remote(m:&V)->Reply{
    use base64::{Engine,engine::general_purpose::STANDARD};
    if m["role"]!="full"{return error(Code::FORBIDDEN,"auth")}
    if m["method"]=="GET"{return key()}
    if !m["headers"].as_object().is_some_and(|h|
        h.iter().any(|(k,v)|k.eq_ignore_ascii_case("content-type")&&is_json(text(v)))){
        return error(Code::FORBIDDEN,"auth")
    }
    let bytes=text(&m["body"]);
    if bytes.len()>10924{return error(Code::PAYLOAD_TOO_LARGE,"size")}
    match STANDARD.decode(bytes){
        Ok(data)=>run(&data).await,
        Err(_)=>error(Code::BAD_REQUEST,"subscription")
    }
}
async fn run(raw:&[u8])->Reply{
    if raw.len()>8192{return error(Code::PAYLOAD_TOO_LARGE,"size")}
    let Some(s)=INSTANCE.get()else{return unavailable()};
    let Ok(v)=serde_json::from_slice::<V>(raw)else{return error(Code::BAD_REQUEST,"subscription")};
    let is_test=v["action"]=="test";
    let result=tokio::task::spawn_blocking(move||actions::change(s,v)).await;
    match result{
        Ok(Ok(sub)) if is_test=>dispatch::test(s,sub).await,
        Ok(Ok(v))=>ok(v),
        Ok(Err(e))=>e,
        _=>unavailable()
    }
}

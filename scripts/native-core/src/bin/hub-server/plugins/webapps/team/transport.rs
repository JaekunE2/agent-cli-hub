use super::*;
use axum::{body::{Body,to_bytes},http::Request};
use hmac::{Hmac,KeyInit,Mac};
use hyper::client::conn::http1;
use hyper_util::rt::TokioIo;

fn sign(key:&str,data:&str)->Result<String>{
    let mut mac=Hmac::<sha2::Sha256>::new_from_slice(key.as_bytes()).map_err(|_|REFUSED)?;
    mac.update(data.as_bytes());
    Ok(crate::hex(&mac.finalize().into_bytes()))
}

// Authenticate and submit over one connection. No redirects, retries or bearer keys.
pub(super) async fn send(port:u16,hub:u16,key:&str,body:String)->Result<Reply>{
    let host=format!("127.0.0.1:{port}");
    let nonce=crate::auth::random().map_err(|_|REFUSED)?;
    let stream=tokio::net::TcpStream::connect((std::net::Ipv4Addr::LOCALHOST,port)).await.map_err(|_|REFUSED)?;
    let (mut tx,connection)=http1::handshake(TokioIo::new(stream)).await.map_err(|_|REFUSED)?;
    tokio::spawn(connection);
    let probe=Request::get("/health").header("host",&host).header("x-ai-challenge",&nonce)
        .body(Body::empty()).map_err(|_|REFUSED)?;
    let res=tx.send_request(probe).await.map_err(|_|REFUSED)?;
    let ticket=res.headers().get("x-ai-ticket").and_then(|v|v.to_str().ok())
        .filter(|s|s.len()==64&&s.bytes().all(|c|c.is_ascii_hexdigit())).ok_or(REFUSED)?;
    let proof=sign(key,&format!("relay-service-v1\n{hub}\n{nonce}\n{ticket}"))?;
    if res.status()!=Code::OK||!res.headers().get("x-ai-proof")
        .is_some_and(|v|bool::from(v.as_bytes().ct_eq(proof.as_bytes()))){return Err(REFUSED)}
    let action=sign(key,&format!("relay-action-v1\n{hub}\n{nonce}\n{ticket}\n{body}"))?;
    to_bytes(Body::new(res.into_body()),4096).await.map_err(|_|REFUSED)?;
    tx.ready().await.map_err(|_|REFUSED)?;
    let req=Request::post("/api").header("host",host).header("content-type","application/json")
        .header("x-ai-challenge",nonce).header("x-ai-proof",action)
        .header("x-ai-workflow","1").header("x-ai-relay","1")
        .body(Body::from(body)).map_err(|_|REFUSED)?;
    let res=tx.send_request(req).await.map_err(|_|UNAVAILABLE)?;
    let status=res.status();
    if !matches!(status.as_u16(),200|400|403|409|413){return Err(UNAVAILABLE)}
    let raw=to_bytes(Body::new(res.into_body()),4*1024*1024).await.map_err(|_|UNAVAILABLE)?;
    let data:V=serde_json::from_slice(&raw).map_err(|_|UNAVAILABLE)?;
    if !data.is_object(){return Err(UNAVAILABLE)}
    Ok((status,Json(data)))
}

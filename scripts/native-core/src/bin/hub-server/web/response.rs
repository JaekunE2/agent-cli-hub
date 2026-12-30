use super::*;
use axum::http::{HeaderMap,HeaderValue,Uri};

pub(super) async fn send(keys:&Arc<auth::Keys>,uri:&Uri,request:&HeaderMap,remote:bool)->Response{
    let Some(file)=release::asset(uri,remote).await else{
        return (StatusCode::NOT_FOUND,[("cache-control","no-store")]).into_response()
    };
    let read=|key:&str|request.get(key).and_then(|v|v.to_str().ok()).unwrap_or("");
    let gzip=pack::gzip(&file,keys,read("accept-encoding")).await;
    let encoded=gzip.is_some();
    let etag=if encoded{format!("\"gz-{}\"",hex(&file.digest))}else{file.etag};
    let unchanged=read("if-none-match").split(',').any(|t|
        t.trim()=="*"||t.trim().trim_start_matches("W/")==etag);
    let cache=if uri.path()=="/hub-toggle.webp"{"private, max-age=31536000, immutable"}else{"private, no-cache"};
    let headers=[("cache-control",cache),("etag",etag.as_str()),("content-type",file.mime),
        ("x-content-type-options","nosniff"),("referrer-policy","no-referrer")];
    let mut response=if unchanged{(StatusCode::NOT_MODIFIED,headers).into_response()}
        else{(headers,gzip.unwrap_or(file.body)).into_response()};
    let h=response.headers_mut();
    if file.slot.is_some(){h.insert("vary",HeaderValue::from_static("Accept-Encoding"));}
    if encoded{h.insert("content-encoding",HeaderValue::from_static("gzip"));}
    if uri.path()=="/plugins/mobile-web/sw.js"{h.insert("service-worker-allowed",HeaderValue::from_static("/"));}
    response
}

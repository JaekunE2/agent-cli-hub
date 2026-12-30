use super::*;
use axum::http::{HeaderMap,HeaderValue,Uri};
use serde_json::Value;
use crate::library::files as disk;
mod payload;

fn format(uri:&Uri)->String{
    let kind=uri.query().and_then(|q|reqwest::Url::parse(&format!("http://localhost/?{q}")).ok())
        .and_then(|u|u.query_pairs().find(|(k,_)|k=="format").map(|(_,v)|v.into_owned()));
    match kind.as_deref(){
        Some(v@("docx"|"pptx"|"hwp"|"mmd"|"pdf"|"wiki-pdf"|"data"|"database"|"archive"|"convert"))=>v.into(),
        _=>"sheet".into()
    }
}
pub(super) fn gzip(raw:&str)->bool{
    raw.split(',').any(|item|{
        let mut parts=item.split(';').map(str::trim);
        parts.next().is_some_and(|x|x.eq_ignore_ascii_case("gzip"))&&parts.all(|v|
            v.split_once('=').is_some_and(|(k,n)|k.trim().eq_ignore_ascii_case("q")&&
                n.trim().parse::<f32>().is_ok_and(|q|q>0.&&q<=1.)))
    })
}
pub(super) async fn get(uri:&Uri,h:&HeaderMap)->Response{
    let kind=format(uri);
    let gz=h.get("accept-encoding").and_then(|v|v.to_str().ok()).is_some_and(gzip);
    let tag=h.get("if-none-match").and_then(|v|v.to_str().ok()).unwrap_or("").to_owned();
    static JOBS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let Ok(permit)=JOBS.acquire().await else{return unavailable()};
    spawn_blocking(move||{
        let _hold=permit;
        let Some((etag,body))=payload::load(&kind,gz,&tag)else{return unavailable()};
        let mut res=if let Some(bytes)=body{
            let mut r=bytes.into_response();
            if gz{r.headers_mut().insert("content-encoding",HeaderValue::from_static("gzip"));}
            r
        }else{StatusCode::NOT_MODIFIED.into_response()};
        for (key,val) in [("x-hub-editor",kind.as_str()),("x-hub-office-version","2"),
            ("vary","Accept-Encoding"),("etag",&etag),("cache-control","private, no-cache"),
            ("content-type","text/javascript; charset=utf-8"),("x-content-type-options","nosniff")]{
            res.headers_mut().insert(key,HeaderValue::from_str(val).unwrap());
        }
        res
    }).await.unwrap_or_else(|_|unavailable())
}
fn unavailable()->Response{(StatusCode::SERVICE_UNAVAILABLE,[("cache-control","no-store")]).into_response()}

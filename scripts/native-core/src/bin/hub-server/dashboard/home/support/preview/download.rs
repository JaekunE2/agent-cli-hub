use super::*;
use axum::response::{Response,IntoResponse};
use axum::http::header::CACHE_CONTROL;
pub(crate) async fn request(State(h):State<Hub>,headers:axum::http::HeaderMap,
    axum::Json(b):axum::Json<V>)->Response{
    if !sessions::local(&headers){return StatusCode::FORBIDDEN.into_response()}
    let mut out=if b["op"]=="video"{
        let terms=if b["term"].is_null()&&b["sid"].is_null(){vec![]}else{
            match h.host.display(&h.auth.token).await{Ok((t,_))=>t,_=>return IO.into_response()}
        };
        let read=tokio::task::spawn_blocking(move||{
            let s=scope::resolve(&b,&terms)?;
            reports::video::bytes(&s.keys,text(&b["id"]))
        }).await.unwrap_or(Err(IO));
        match read{
            Ok(bytes)=>([("content-type","video/webm"),("x-content-type-options","nosniff")],bytes).into_response(),
            Err(status)=>status.into_response()
        }
    }else{crate::dashboard::home::run(h,"/api/preview",Some(b),false).await.into_response()};
    out.headers_mut().insert(CACHE_CONTROL,"no-store".parse().unwrap());
    out
}

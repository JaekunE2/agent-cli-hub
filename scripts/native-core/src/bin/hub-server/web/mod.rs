use crate::{auth,Hub};
use axum::{body::Bytes,extract::{Request,State},response::{IntoResponse,Response},http::StatusCode};
use sha2::{Digest,Sha256};
use tokio::{sync::OnceCell,task::spawn_blocking};
mod files;
mod office;
pub(crate) mod mobile;
pub(crate) mod locale;
pub mod relay;
mod release;
#[cfg(windows)]pub(crate) mod watch;
mod pack;
mod toggle;
mod page;
mod response;
use std::sync::Arc;
use crate::hex;
#[derive(Clone)]
struct Asset{
    digest:[u8;32],body:Bytes,mime:&'static str,etag:String,
    stamp:Option<(std::time::SystemTime,u64)>,slot:Option<String>,
    gzip:Arc<OnceCell<Option<Bytes>>>
}
impl Asset{
    fn new(data:Vec<u8>,mime:&'static str)->Self{
        let digest:[u8;32]=Sha256::digest(&data).into();
        Self{digest,body:data.into(),mime,etag:format!("\"{}\"",hex(&digest)),
            stamp:None,slot:None,gzip:Default::default()}
    }
}
pub fn revision()->Option<String>{Some(release::snapshot(None)?.revision.clone())}

pub async fn serve(State(h):State<Hub>,req:Request)->Response{
    let url=req.uri().path();
    if url=="/office-editor.js"{return office::get(req.uri(),req.headers()).await}
    if url=="/share"&&mobile::enabled(){
        if req.method()==axum::http::Method::GET{
            return axum::response::Redirect::temporary("/?open=share").into_response()
        }
        return (StatusCode::SERVICE_UNAVAILABLE,[("content-type","text/html; charset=utf-8"),("cache-control","no-store")],
            r#"<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>공유 대기</title><p>공유를 받으려면 설치된 허브 앱을 먼저 열고 다시 공유하세요.</p><a href="/">허브 열기</a></html>"#).into_response()
    }
    if url=="/"{
        let Some(page)=release::loaded().await else{
            return (StatusCode::SERVICE_UNAVAILABLE,"Hub UI unavailable").into_response()
        };
        let seed=spawn_blocking(page::seed).await.unwrap_or_default();
        let head=format!("<head><script>window.HUB_FILE_HOST=true{seed}</script>");
        let packed=if release::query(req.uri(),"hubRetry").is_some(){None}
            else{release::packed(page.clone(),false).await};
        let template=packed.as_ref().map_or(&page.html,|p|&p.html);
        let html=template.replacen("<head>",&head,1);
        let mut out=([("content-type","text/html; charset=utf-8"),("cache-control","no-store"),
            ("x-content-type-options","nosniff"),("referrer-policy","no-referrer"),
            ("x-frame-options","DENY")],html).into_response();
        if req.extensions().get::<bool>()==Some(&true){auth::attach(&h,&mut out)}
        return out
    }
    response::send(&h.auth,req.uri(),req.headers(),false).await
}

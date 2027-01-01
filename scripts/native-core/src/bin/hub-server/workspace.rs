use crate::Hub;
use axum::{http::{StatusCode as Code,HeaderMap,Method},routing::{get,patch},extract::DefaultBodyLimit,Router,Json};
use std::path::Path;
use serde_json::{Value as V,json};
#[path="../ptyhost/folder.rs"]pub(crate) mod folder;
mod binding;
mod launch;
pub(crate) mod remember;
pub(crate) fn prepare(req:&mut V,b:&V)->std::result::Result<(),Reply>{
    launch::prepare(req,b).map_err(|e|error::answer(&HeaderMap::new(),Err(e),Code::CONFLICT))
}
pub(crate) mod display;
mod error;
mod http;
mod group;
mod rules;
mod scope;
mod session;
mod store;
mod trust;

type Result<T>=std::result::Result<T,&'static str>;
type Reply=(Code,Json<V>);
const IO:&str="WORKSPACE_UNAVAILABLE";
const STALE:&str="REVISION_CONFLICT";
const INVALID:&str="INVALID_INPUT";
const BAD:&str="INVALID_FOLDER";
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn list(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn inspect(v:&V)->Result<V>{folder::inspect(v.as_str().ok_or(BAD)?).ok_or(BAD)}
pub(crate) fn routes()->Router<Hub>{
    Router::new()
        .route("/api/trusted-folders",get(http::index).post(http::index))
        .route("/api/trusted-folders/{id}",patch(http::change).delete(http::change))
        .route("/api/sessions/{key}/folders",get(http::folders).put(http::folders))
        .route("/api/session-groups/{id}/folders",get(http::group_folders).put(http::group_folders))
        .layer(DefaultBodyLimit::max(65536))
        .route("/api/workspace/rules",get(http::rules).post(http::rules).layer(DefaultBodyLimit::max(3*1024*1024+4096)))
}
pub(crate) async fn summary(h:Hub,key:&str)->Reply{
    error::answer(&HeaderMap::new(),read(h,key.to_owned(),None).await.map(|v|session::summary(&v)),Code::OK)
}
async fn read(h:Hub,key:String,input:Option<V>)->Result<V>{
    if key.len()>140{return Err("SESSION_NOT_FOUND")}
    let terms=h.host.folders(&h.auth.token).await.map_err(|_|IO)?;
    http::work(move||{
        let s=scope::resolve(&key,&terms)?;
        let _claim=if let Some(id)=s.native.strip_prefix("session:").and_then(|k|k.split_once(':')).map(|(_,id)|id).filter(|_|input.is_some()){
            Some(crate::sessions::erase::claim(id).ok_or(STALE)?)
        }else{None};
        store::with(input.is_some(),|v|session::describe(v,s,input))
    }).await
}

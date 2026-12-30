use axum::{Json,http::{HeaderMap,Method,StatusCode as Code},extract::Query};
use serde_json::{Value as V,json};
use std::{collections::HashMap,path::Path};
use tokio::task::spawn_blocking;
mod disk;
pub(crate) mod summary;
mod source;
mod registry;
mod compat;
pub(crate) use compat::{hub_version,plugin_catalog};
mod feed;
pub(crate) use feed::github::private as github_token;
mod catalog;
mod inspect;
mod asset;
mod describe;
mod local_pkg;
mod manifest;
pub(crate) mod package;
pub(crate) mod apps;
pub(crate) mod outputs;
pub(crate) mod runs;
pub(crate) mod action;
pub(crate) mod link;
pub(crate) mod artifacts;
pub(crate) mod manage;
pub(crate) mod export;
pub(crate) mod accounts;

fn writer()->Result<impl Drop,Fail>{package::Write::enter()}

async fn app(id:&str)->Result<V,Fail>{
    let mut store=disk::load().await?;
    let mut list=store["apps"].as_array_mut().ok_or_else(unavailable)?.iter_mut().filter(|a|a["id"]==id);
    let item=list.next().ok_or_else(||fail(Code::NOT_FOUND,"등록되지 않은 앱입니다."))?;
    if list.next().is_some(){return Err(fail(Code::CONFLICT,"같은 앱 ID가 여러 개입니다."))}
    Ok(item.take())
}
pub(crate) mod runtime;
pub(crate) mod updates;
pub use source::{adapters,change};
pub use asset::asset;
pub use inspect::inspect;

type Fail=(Code,Json<V>);
type Reply=Result<Json<V>,Fail>;
type Params=HashMap<String,String>;
fn fail(code:Code,msg:&str)->Fail{(code,Json(json!({"error":msg})))}
fn invalid()->Fail{fail(Code::BAD_REQUEST,"앱스토어 주소와 목록 형식을 확인하세요.")}
fn unavailable()->Fail{fail(Code::SERVICE_UNAVAILABLE,"앱스토어 데이터를 읽거나 저장할 수 없습니다.")}
fn local(h:&HeaderMap)->Result<(),Fail>{
    if crate::schedule_read::local(h)&&!h.contains_key("cf-connecting-ip")&&!h.contains_key("x-hub-relay-role"){
        Ok(())
    }else{Err(fail(Code::FORBIDDEN,"허브 PC에서 설정하세요."))}
}
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}

pub async fn catalog(h:HeaderMap)->Reply{
    local(&h)?;
    let store=disk::load().await?;
    let mut body=catalog::get(&store).await?;
    spawn_blocking(move||{
        let plat=compat::platform();
        let apps:HashMap<_,_>=rows(&store["apps"]).iter()
            .filter_map(|a|Some((a["storeSource"]["key"].as_str()?,a))).collect();
        body["hubVersion"]=plat["hubVersion"].clone();
        for e in body["entries"].as_array_mut().ok_or_else(unavailable)?{
            let app=apps.get(text(&e["key"])).copied().unwrap_or(&V::Null);
            let installed=&app["storeSource"];
            let missing=compat::unmet(&e["requires"],&plat);
            e["installed"]=json!(text(&installed["version"]));
            e["installedId"]=json!(text(&app["id"]));
            e["installedDigest"]=json!(text(&installed["digest"]));
            e["compatible"]=json!(missing.is_empty());
            e["unmet"]=json!(missing);
            if let Some(fields)=e.as_object_mut(){fields.remove("local");}
        }
        Ok(Json(body))
    }).await.map_err(|_|unavailable())?
}

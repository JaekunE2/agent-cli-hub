use super::*;
use crate::{Hub,archive::file,library::files};
use axum::{extract::State,response::{Response,IntoResponse}};
use std::{path::PathBuf,fs,io::ErrorKind};
mod storage;
mod linked;
mod brain;
pub(crate) mod reviews;
pub(crate) mod remote;
mod pins;
pub(crate) mod summary;
mod metadata;
mod target;
mod read;
mod stream;
mod snapshot;
mod content;
pub(crate) use content::content_sha256;
pub(crate) use snapshot::verified;
pub(crate) fn code_kind(ext:&str)->&'static str{metadata::media::kind(ext).0}
pub(crate) fn code_stream(f:fs::File,info:&V,headers:&HeaderMap,dl:bool)->Option<Response>{
    stream::reply(f,info,headers,dl).ok()
}
mod write;
mod converted;
pub use converted::converted;
pub use read::{list,download};
pub(crate) fn trace(key:&str)->Option<V>{read::entries(key,false).ok()}
pub use write::{add,check,hide,open_native};
pub(super) use write::attach;
pub(crate) async fn attach_diagram(term:&V,item:V)->bool{
    let id=text(&item["id"]);
    if !crate::schedule::input::uuid(id){return false}
    let Ok(root)=std::env::current_dir()else{return false};
    let path=root.join("data/floorplan-diagrams").join(id).join("architecture.html");
    if files::absolute(text(&item["path"])).ok().as_ref()!=Some(&path){return false}
    write::attach(term,vec![item]).await.is_ok_and(|v|!rows(&v).is_empty())
}
pub(crate) async fn attach_dots(term:&V,item:V)->bool{
    let Some(root)=std::env::current_dir().ok().map(|p|p.join("data/dot-outputs"))else{return false};
    let Ok(path)=files::absolute(text(&item["path"]))else{return false};
    if !path.starts_with(root){return false}
    write::attach(term,vec![item]).await.is_ok_and(|v|!rows(&v).is_empty())
}

fn denied()->Fail{fail(Code::FORBIDDEN,"이 세션에서 사용할 수 없는 산출물입니다.")}
fn changed()->Fail{fail(Code::CONFLICT,"산출물 연결이 바뀌었습니다. 새로고침 후 확인하세요.")}
fn error()->Fail{fail(Code::SERVICE_UNAVAILABLE,"산출물 연결 정보를 읽거나 저장하지 못했습니다.")}
fn same(a:&str,b:&str)->bool{
    if cfg!(windows){a.to_lowercase()==b.to_lowercase()}else{a==b}
}
fn visible(entry:&V,path:&str)->bool{
    !rows(&entry["hidden"]).iter().any(|v|same(text(v),path))
}
fn pin_id(key:&str,row:&V)->String{
    let raw=json!([key,row["path"],row["addedAt"]]).to_string();
    crate::schedule::storage::digest(raw.as_bytes())[..32].to_owned()
}

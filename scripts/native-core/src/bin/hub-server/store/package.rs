use super::*;
use crate::schedule::storage::digest;
use std::path::PathBuf;
pub(super) mod github;
mod setup;
pub(super) mod plugin;
mod guard;
mod remove;
pub use remove::remove;
pub(super) use guard::{Write,Export};
mod auto;
mod backup;
pub(super) use auto::automatic;
pub(crate) use guard::{stop,reopen,busy};
mod prepare;
mod install;
mod persist;

struct Package{
    stage:tempfile::TempDir,
    app:V,
    raw:V,
    review:V,
    source:V
}
fn bad(msg:&str)->Fail{fail(Code::BAD_REQUEST,msg)}
fn conflict()->Fail{fail(Code::CONFLICT,"앱 또는 설치 파일이 변경됐습니다. 다시 확인하세요.")}
fn matches(v:&V,key:&str)->bool{v["storeSource"]["key"]==key}

pub async fn handle(h:HeaderMap,Json(b):Json<V>)->Reply{
    local(&h)?;
    let key=b["key"].as_str().filter(|k|!k.is_empty()).ok_or_else(invalid)?;
    let expected=text(&b["digest"]);
    if b.get("digest").is_some_and(|d|!d.is_string()&&!d.is_null())||
        !expected.is_empty()&&!expected.strip_prefix("sha256:").is_some_and(|s|s.len()==64&&s.bytes().all(|n|n.is_ascii_hexdigit())){
        return Err(bad("잘못된 패키지 SHA-256입니다."))
    }
    let store=disk::load().await?;
    let previous=rows(&store["apps"]).iter().find(|a|matches(a,key)).cloned().unwrap_or_default();
    let update=b["update"]==true;
    if update&&previous.is_null(){return Err(bad("업데이트할 설치본이 없습니다."))}
    if !update&&!expected.is_empty()&&!previous.is_null(){return Err(bad("이미 설치된 앱입니다."))}
    let mut catalog=catalog::get(&store).await?;
    let entry=catalog["entries"].as_array_mut().and_then(|list|list.iter_mut().find(|e|e["key"]==key))
        .map(V::take).ok_or_else(||fail(Code::NOT_FOUND,"목록에서 앱을 찾을 수 없습니다."))?;
    let remote=if entry["local"].is_null(){Some(github::download(&entry,expected).await?)}else{None};
    let old=previous.clone();
    let pkg=spawn_blocking(move||prepare::stage(entry,remote,&old)).await.map_err(|_|unavailable())??;
    if expected.is_empty(){return Ok(Json(json!({"ok":true,"package":pkg.review})))}
    if pkg.source["digest"]!=expected{return Err(conflict())}
    let result=install::commit(pkg,b,previous,store["sources"].clone(),false).await?;
    Ok(Json(json!({"ok":true,"package":result})))
}

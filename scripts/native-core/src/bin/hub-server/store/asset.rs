use super::*;
use axum::response::{IntoResponse,Response};
use std::time::Instant;
use tokio::sync::Mutex;

struct Cache{at:Instant,sources:Vec<V>,paths:HashMap<String,String>}
static CACHE:Mutex<Option<Cache>>=Mutex::const_new(None);
pub async fn reset(){*CACHE.lock().await=None}
fn sources(list:&[V])->Vec<V>{
    list.iter().filter(|v|v["path"].is_string()&&v.get("url").is_none()).cloned().collect()
}
fn mappings<'a>(entries:impl Iterator<Item=&'a V>)->HashMap<String,String>{
    entries.filter_map(|v|Some((v["key"].as_str()?.into(),v["local"].as_str()?.into()))).collect()
}
pub async fn remember(list:&[V],entries:&[V]){
    let cache=Cache{at:Instant::now(),sources:sources(list),paths:mappings(entries.iter())};
    *CACHE.lock().await=Some(cache);
}

pub async fn asset(h:HeaderMap,Query(q):Query<Params>)->Result<Response,Fail>{
    local(&h)?;
    let missing=||fail(Code::NOT_FOUND,"not found");
    let file=q.get("file").filter(|f|registry::asset_file(f)).ok_or_else(missing)?.clone();
    let key=q.get("key").filter(|k|k.starts_with("local:")).ok_or_else(missing)?;
    let list=sources(rows(&disk::load().await?["sources"]));
    let mut guard=CACHE.lock().await;
    if guard.as_ref().is_none_or(|c|c.at.elapsed().as_secs()>=120||c.sources!=list){
        let found=catalog::read(&list).await;
        let paths=mappings(found.iter().flatten().flat_map(|(entries,_)|entries));
        *guard=Some(Cache{at:Instant::now(),sources:list,paths});
    }
    let folder=guard.as_ref().and_then(|c|c.paths.get(key)).cloned().ok_or_else(missing)?;
    drop(guard);
    let mime=match file.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(){
        "jpg"|"jpeg"=>"image/jpeg","svg"=>"image/svg+xml","png"=>"image/png","webp"=>"image/webp",
        _=>return Err(missing())
    };
    let body=spawn_blocking(move||disk::read(&Path::new(&folder).join(file),16*1024*1024))
        .await.map_err(|_|unavailable())?.ok_or_else(missing)?;
    Ok(([("content-type",mime),("cache-control","private, no-cache"),
        ("content-security-policy","default-src 'none'; style-src 'unsafe-inline'; sandbox"),
        ("x-content-type-options","nosniff")],body).into_response())
}

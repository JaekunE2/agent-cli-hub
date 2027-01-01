use crate::schedule::view::{self,history};
use axum::{extract::{Path,Query},http::{HeaderMap,StatusCode},Json};
use serde_json::{json,Value as V};
use std::{collections::HashMap,fs,io::Read};
type Reply=(StatusCode,Json<V>);
type Params=HashMap<String,String>;
use crate::schedule::storage;
pub const FILE:&str="data/schedules.json";
pub const MAX:u64=64*1024*1024;
mod response;
mod capabilities;
pub(crate) use capabilities::installed;
pub(crate) mod summary;
pub mod retry;
mod outputs;
pub use outputs::result;
mod routes;
pub use routes::router;
pub fn local(h:&HeaderMap)->bool{
    !h.keys().any(|k|crate::schedule::input::proxy(k.as_str()))
}
pub async fn list(axum::extract::State(hub):axum::extract::State<crate::Hub>,h:HeaderMap)->Reply{
    let local=local(&h);
    let (status,Json(mut v))=read(None,None,local).await;
    if local&&status.is_success()&&v["capabilities"].is_object(){
        if !crate::instance::enabled(hub.port,"CCD_SCHEDULES"){
            v["capabilities"]["readOnly"]=true.into();
            return (status,Json(v))
        }
        let launch=hub.host.schedule_launch;
        let Ok(caps)=tokio::task::spawn_blocking(move||capabilities::local(launch)).await else{
            return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"code":"SCHEDULE_UNAVAILABLE","error":"예약 실행기 정보를 읽지 못했습니다."})))
        };
        if let (Some(target),V::Object(fields))=(v["capabilities"].as_object_mut(),caps){target.extend(fields)}
    }
    (status,Json(v))
}
pub async fn detail(h:HeaderMap,Path(id):Path<String>)->Reply{read(Some(id),None,local(&h)).await}
pub async fn runs(h:HeaderMap,Path(id):Path<String>,Query(q):Query<Params>)->Reply{
    read(Some(id),Some(q),local(&h)).await
}
pub fn load()->Option<V>{snapshot(false).map(|p|p.0)}
pub fn snapshot(writing:bool)->Option<(V,String)>{
    let path=std::path::Path::new(FILE);
    if !crate::settings::check(path.parent()?,true).ok()?{return Some(empty())}
    let meta=match fs::symlink_metadata(path){
        Ok(m)=>m,Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Some(empty()),_=>return None
    };
    #[cfg(windows)] {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes()&0x400!=0{return None}
    }
    if !meta.is_file()||meta.len()>MAX{return None}
    let mut buf=Vec::new();
    if fs::File::open(path).ok()?.take(MAX+1).read_to_end(&mut buf).ok()? as u64>MAX{return None}
    let data:V=serde_json::from_slice(&buf).ok()?;
    storage::schema::valid(&data).then(||(data,if writing{storage::digest(&buf)}else{String::new()}))
}
fn empty()->(V,String){(json!({"schemaVersion":1,"seq":0,"schedules":[],"runs":[],"manualRequests":{}}),String::new())}
static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
pub async fn sequence()->Option<u64>{
    let permit=LIMIT.try_acquire().ok()?;
    tokio::task::spawn_blocking(move||{
        let _permit=permit;
        load()?["seq"].as_u64()
    }).await.ok()?
}
pub(crate) async fn read(id:Option<String>,q:Option<Params>,local:bool)->Reply{
    // List and history refresh together after a change, often in more than one tab.
    if let Ok(Ok(permit))=tokio::time::timeout(std::time::Duration::from_secs(2),LIMIT.acquire()).await{
        if let Ok(Some(reply))=tokio::task::spawn_blocking(move||{
            let _permit=permit;
            response::get(&load()?,id.as_deref(),q,local)
        }).await{return reply}
    }
    (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"code":"SCHEDULE_UNAVAILABLE","error":"Schedule service is unavailable"})))
}

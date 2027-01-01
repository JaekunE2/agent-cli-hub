use super::*;
use crate::sessions;
use std::sync::{LazyLock,Mutex};
mod prefs;
pub(crate) mod login;
mod quota;
pub(crate) use quota::{observe_usage,observe_swap,decorate};
pub(crate) mod candidates;
pub(crate) async fn relay_catalog()->Reply{
    tokio::task::spawn_blocking(||{
        match prefs::read(None){
            Ok(value)=>{
                let mut options=models::read(&value);
                for agent in ["claude","agy","codex","cursor"]{
                    if let Some(rows)=options[agent]["models"].as_array_mut(){
                        for row in rows{
                            let label=s(&row["label"]);
                            if label.contains(['@','\\'])||label.contains("://")||label.starts_with('/'){row["label"]=row["id"].clone()}
                        }
                    }
                }
                (StatusCode::OK,Json(json!({"options":options})))
            }
            Err(e)=>deny(e)
        }
    }).await.unwrap_or_else(|_|deny(IO))
}
mod models;
pub(super) fn fast_supported(model:&str)->bool{
    let catalog=models::read(&V::Null);
    let options=&catalog["codex"];
    let id=if model.is_empty(){s(&options["defaultModel"])}else{model};
    !list(&options["models"]).iter().any(|m|m["id"]==id&&m["supportsFast"]==false)
}
pub(super) fn candidate_models()->V{models::read(&prefs::read(None).unwrap_or_default())}
mod config;
pub(super) mod choices;
type Fail=(StatusCode,&'static str);
type Result<T>=std::result::Result<T,Fail>;
const IO:Fail=(StatusCode::SERVICE_UNAVAILABLE,"계정 기본값 파일을 확인할 수 없습니다.");
const BAD:Fail=(StatusCode::BAD_REQUEST,"CLI, 계정, 모델과 추론 수준을 확인하세요.");
fn s(v:&V)->&str{v.as_str().unwrap_or_default()}
fn list(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn deny((code,msg):Fail)->Reply{(code,Json(json!({"ok":false,"error":msg})))}
async fn handle(h:HeaderMap,b:Option<V>,catalog:bool)->Reply{
    if !sessions::local(&h){return deny((StatusCode::FORBIDDEN,"로컬 허브에서만 사용할 수 있습니다."))}
    match tokio::task::spawn_blocking(move||{
        let value=prefs::read(b.as_ref())?;
        Ok(if catalog{json!({"options":models::read(&value),"accountPrefs":value})}else{value})
    }).await{
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),
        Ok(Err(e))=>deny(e),
        Err(_)=>deny(IO)
    }
}
pub(crate) async fn get(h:HeaderMap)->Reply{handle(h,None,false).await}
pub(crate) async fn catalog(h:HeaderMap)->Reply{handle(h,None,true).await}
pub(crate) async fn set(h:HeaderMap,Json(b):Json<V>)->Reply{handle(h,Some(b),false).await}
pub(crate) fn launched(b:&V)->Option<V>{
    if b["rememberPreferences"]==false||!matches!(s(&b["kind"]),"claude"|"agy"|"codex")||
        (b.get("model").is_none()&&b.get("effort").is_none()&&b.get("serviceTier").is_none()&&s(&b["account"]).is_empty()){return None}
    Some(json!({"agent":b["kind"],"account":s(&b["account"]),"model":s(&b["model"]),"effort":s(&b["effort"]),"serviceTier":s(&b["serviceTier"])}))
}
pub(crate) fn remember(prefs:V){
    if prefs::read(Some(&prefs)).is_err(){eprintln!("Could not save CLI preferences");}
}
pub(crate) use models::observed;

#[test]
fn launch_preserves_codex_tier(){
    let mut b=json!({"kind":"codex","serviceTier":"fast"});
    assert_eq!(launched(&b).unwrap()["serviceTier"],"fast");
    b["serviceTier"]=json!("default");
    assert_eq!(launched(&b).unwrap()["serviceTier"],"default");
    b["rememberPreferences"]=false.into();
    assert!(launched(&b).is_none());
}

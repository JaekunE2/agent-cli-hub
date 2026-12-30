use super::*;
use tokio::{sync::Mutex,task::spawn_blocking};
mod plan;
use cards::timeline::append;
pub(in crate::projects) mod approved;
mod scope;
mod baseline;
pub(in crate::projects) mod writer;
pub(in crate::projects) fn chat_folder(p:&V,t:&V)->Option<std::path::PathBuf>{writer::folder(p,t)}
pub(in crate::projects) mod changes;
mod input;
mod selection;
pub(in crate::projects) mod auto;
mod prompt;
mod record;
mod recovery;
pub(crate) mod review;
mod settle;
mod observe;
pub(crate) use observe::observe;
pub(in crate::projects) use observe::{reply_event,extract};
pub(crate) mod held;
mod api;
mod remove;
mod improve;
pub(crate) use improve::improvement;
pub(crate) use remove::remove;
pub(crate) use settle::api_finished;
pub(crate) use recovery::recover;
pub(in crate::projects) use recovery::team::recover_team;
pub(crate) use record::bind;
type Output=std::result::Result<V,Reply>;
static LOCKS:[Mutex<()>;64]=[const{Mutex::const_new(())};64];
fn conflict(error:&'static str)->Reply{deny((StatusCode::CONFLICT,error))}
fn unknown()->Reply{
    (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"ok":false,"code":"DELIVERY_UNKNOWN",
        "delivery":"unconfirmed","error":"실행 결과를 확인하지 못했습니다. 카드를 다시 열어 확인하세요."})))
}
pub(crate) async fn start(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return deny((StatusCode::FORBIDDEN,"로컬 허브에서만 실행할 수 있습니다."))}
    crate::projects::plan::requests::post(h,"/api/projects/start",q,b,None).await
}
pub(crate) async fn begin(h:Hub,mut b:V,local:bool)->Reply{
    if !h.host.project{return conflict("터미널 호스트 업데이트가 필요합니다.")}
    if !b.as_object().is_some_and(|m|m.iter().all(|(k,v)|match k.as_str(){
        "projectId"|"taskId"|"previousTerm"=>v.as_str().is_some_and(|s|!s.is_empty()&&s.len()<=128),
        "retry"|"freshContext"=>v.is_boolean(),_=>false
    }))||!b["projectId"].is_string()||!b["taskId"].is_string(){return deny(INVALID)}
    if local{b["_manualLocal"]=json!(true)}
    let Some(lease)=crate::activity::begin(&h,"프로젝트 준비")else{return deny(IO)};
    match tokio::spawn(async move{let _lease=lease;dispatch(h,b).await}).await{
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),Ok(Err(e))=>e,Err(_)=>unknown()
    }
}
async fn dispatch(h:Hub,b:V)->Output{
    let key=crate::schedule::storage::digest(text(&b["projectId"]).as_bytes());
    let _lock=LOCKS[usize::from_str_radix(&key[..2],16).unwrap()%64].lock().await;
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|deny(IO))?;
    let port=h.port;
    let auth=h.auth.clone();
    let opt=b["_recover"].is_object().then(||b.clone());
    let spec=spawn_blocking(move||plan::prepare(b,terms,port,&auth.token)).await.map_err(|_|unknown())??;
    if spec["apiChatId"].is_string(){return Ok(spec)}
    if spec["deliveryId"].is_string()&&matches!(text(&spec["agent"]),"local"|"claude-api"){return api::start(h,spec).await}
    let existing=spec["alreadyRunning"]==true;
    let card=if existing{spec["projectTask"].clone()}else{spec["meta"]["projectTask"].clone()};
    let term=if existing{Ok(spec)}else{recovery::team::start(&h,spec,opt).await};
    let v=match &term{
        Ok(v) if v["projectTask"]==card=>v.clone(),
        Err((_,Json(e))) if e["delivery"]=="not-sent"=>V::Null,
        _=>return Err(unknown())
    };
    spawn_blocking(move||record::finish(&h,&card,&v)).await.map_err(|_|unknown())?.map_err(|_|unknown())?;
    term
}

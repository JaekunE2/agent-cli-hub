use axum::{extract::Query,http::{HeaderMap,StatusCode},Json};
use serde_json::{json,Value as V};
use files::Source;
pub(crate) mod files;
pub(crate) mod changes;
pub(crate) mod bind;
pub(crate) mod gemini;
pub(crate) mod agy;
mod goal;
pub(crate) mod observed;
pub(crate) mod cost;
pub mod smart;
pub(crate) mod catalog;
pub(crate) mod reader;
mod clean;
pub(crate) mod parse;
pub(crate) mod policy;
mod index;
pub(crate) mod work;
pub(crate) mod branches;
pub(crate) mod extras;
mod page;
mod recent;
pub(crate) mod terminal_events;
pub(crate) mod transcript;
pub(crate) fn resume_source(id:&str)->Option<(&'static str,String)>{
    if !files::valid(id)||policy::read()?.hidden.contains(id){return None}
    let src=catalog::lookup(id)?;
    src.file()?;
    let info=catalog::preview(&src)?;
    if src.agent=="agy"&&(info.auto||info.ide_only||info.cwd.is_empty()){return None}
    Some((src.agent,info.cwd))
}
type Params=std::collections::HashMap<String,String>;
type Reply=(StatusCode,Json<V>);

fn pack(scope:&str,q:&Params,data:&mut V,field:&str){
    if let Some(previous)=q.get("rows"){
        crate::desktop::rows::fields(scope,data,previous,vec![field.into()]);
    }
}
pub async fn recent(h:HeaderMap,Query(q):Query<Params>)->Reply{
    serve(q,false,!crate::schedule_read::local(&h)).await
}
pub async fn transcript(axum::extract::State(h):axum::extract::State<crate::Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    serve_for(q,true,!crate::schedule_read::local(&headers),Some(h.auth)).await
}
pub async fn gemini_get(h:HeaderMap,Query(q):Query<Params>)->Reply{
    gemini_serve(q,!crate::schedule_read::local(&h)).await
}
pub async fn gemini_serve(q:Params,remote:bool)->Reply{
    if q.contains_key("account")||q.contains_key("image")||q.get("id").is_some_and(|s|!gemini::valid(s)){
        return (StatusCode::BAD_REQUEST,Json(json!({"error":"저장된 Gemini 대화만 조회할 수 있습니다."})))
    }
    run(q,true,remote,true,None).await
}
type Auth=Option<std::sync::Arc<crate::auth::Keys>>;
pub async fn serve(q:Params,chat:bool,remote:bool)->Reply{serve_for(q,chat,remote,None).await}
pub(crate) async fn serve_for(q:Params,chat:bool,remote:bool,auth:Auth)->Reply{
    if chat&&!q.get("id").is_some_and(|id|files::valid(id)||gemini::valid(id)){
        return (StatusCode::BAD_REQUEST,Json(json!({"error":"세션 ID를 확인하세요."})))
    }
    run(q,chat,remote,false,auth).await
}
async fn run(mut q:Params,chat:bool,remote:bool,api:bool,auth:Auth)->Reply{
    static WORK:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);
    if remote{q.remove("includeInternal");}
    let Ok(permit)=WORK.try_acquire()else{
        return (StatusCode::TOO_MANY_REQUESTS,Json(json!({"error":"대화 기록 조회 중입니다."})))
    };
    let value=tokio::task::spawn_blocking(move||{
        let _permit=permit;
        if api||chat&&q.get("id").is_some_and(|s|gemini::valid(s)){
            return gemini::read(&q,remote,api)
        }
        if chat{transcript::read_for(&q,remote,auth.as_ref().map(|k|k.token.as_str()))}else{recent::list(&q,remote)}
    }).await.ok().flatten();
    match value{
        Some(v) if v["hidden"]==true=>(StatusCode::NOT_FOUND,Json(v)),
        Some(v)=>(StatusCode::OK,Json(v)),
        None if chat=>(StatusCode::NOT_FOUND,Json(json!({"messages":[],"error":"대화 기록을 찾을 수 없습니다."}))),
        None=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"세션 목록을 확인할 수 없습니다."})))
    }
}

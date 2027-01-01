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
pub(crate) mod model;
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
    if src.agent=="agy"{agy::cli(id)?;}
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
async fn pending(hub:SourceHub<'_>,probe:&V)->Option<V>{
    let h=hub?;
    let info=h.host.info(&h.auth.token).await.ok()?;
    info["terms"].as_array()?.iter().find(|t|{
        let m=&t["meta"];
        t["id"]==probe[0]&&t["exited"].is_null()&&t["lastInputAt"]==0&&
        m["agent"]=="claude"&&m["sessionId"]==probe[1]&&m["newTranscriptId"]==probe[1]
    })?;
    Some(json!({"pending":true,"agent":"claude","messages":[],"base":0,"total":0}))
}
pub async fn recent(axum::extract::State(h):axum::extract::State<crate::Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    serve_for(q,false,!crate::sessions::local(&headers),Some(&h)).await
}
pub async fn transcript(axum::extract::State(h):axum::extract::State<crate::Hub>,headers:HeaderMap,Query(mut q):Query<Params>)->Reply{
    if !headers.contains_key("host")||!crate::sessions::local(&headers){q.remove("directMode");}
    serve_for(q,true,!crate::schedule_read::local(&headers),Some(&h)).await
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
type SourceHub<'a>=Option<&'a crate::Hub>;
pub async fn serve(q:Params,chat:bool,remote:bool)->Reply{serve_for(q,chat,remote,None).await}
pub(crate) async fn serve_for(q:Params,chat:bool,remote:bool,hub:SourceHub<'_>)->Reply{
    if chat&&!q.get("id").is_some_and(|id|files::valid(id)||gemini::valid(id)){
        return (StatusCode::BAD_REQUEST,Json(json!({"error":"세션 ID를 확인하세요."})))
    }
    run(q,chat,remote,false,hub).await
}
async fn run(mut q:Params,chat:bool,remote:bool,api:bool,hub:SourceHub<'_>)->Reply{
    static WORK:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);
    if remote{q.remove("includeInternal");}
    let Ok(permit)=WORK.try_acquire()else{
        return (StatusCode::TOO_MANY_REQUESTS,Json(json!({"error":"대화 기록 조회 중입니다."})))
    };
    let apps=if chat||api||q.get("includeInternal").is_some_and(|v|v=="1"){Default::default()}
        else{recent::internal::app_runs(hub).await};
    let auth=hub.map(|h|h.auth.clone());
    let mut value=tokio::task::spawn_blocking(move||{
        let _permit=permit;
        if api||chat&&q.get("id").is_some_and(|s|gemini::valid(s)){
            return gemini::read(&q,remote,api)
        }
        if !chat{return recent::list(&q,remote,&apps)}
        let mut page=transcript::read_for(&q,remote,auth.as_ref().map(|k|k.token.as_str()))?;
        if !remote&&auth.is_some()&&page["etag"].is_string()&&q.get("directMode").is_some_and(|v|v=="delta"){
            crate::structured::attach_direct(q,&mut page);
        }
        Some(page)
    }).await.ok().flatten();
    if let Some(probe)=value.as_ref().and_then(|v|v.get("pendingLookup")){
        value=pending(hub,probe).await;
    }
    match value{
        Some(v) if v["hidden"]==true=>(StatusCode::NOT_FOUND,Json(v)),
        Some(v)=>(StatusCode::OK,Json(v)),
        None if chat=>(StatusCode::NOT_FOUND,Json(json!({"messages":[],"error":"대화 기록을 찾을 수 없습니다."}))),
        None=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"세션 목록을 확인할 수 없습니다."})))
    }
}

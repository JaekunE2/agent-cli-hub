use super::*;
use axum::{extract::State,http::HeaderMap,routing::post};
use crate::{history,structured,Hub,library::files};
use std::{collections::HashMap,sync::LazyLock};
use regex::Regex;
mod draft;
mod persist;
const BAD:Fail=(Code::BAD_REQUEST,"플레이북 이름과 내용을 확인하세요.");
const GONE:Fail=(Code::NOT_FOUND,"플레이북을 만들 대화를 찾을 수 없습니다.");
fn reply(v:Result<V,Fail>)->Reply{
    match v{Ok(data)=>(Code::OK,Json(data)),Err((c,e))=>(c,Json(json!({"ok":false,"error":e})))}
}
fn text<'a>(v:&'a V,k:&str)->&'a str{v[k].as_str().unwrap_or_default().trim()}
pub fn routes()->Router<Hub>{
    Router::new().route("/api/playbook/draft",post(|State(h),Json(b)|make(h,b)))
        .route("/api/playbook/save",post(persist::save))
}
pub(crate) async fn make(h:Hub,b:V)->Reply{
    let key=text(&b,"session");
    let src=if key.is_empty(){json!({"messages":b["messages"]})}else{
        match collect(&h,key).await{Ok(v)=>v,Err(e)=>return reply(Err(e))}
    };
    reply(tokio::task::spawn_blocking(move||draft::format(&b,&src,&h.auth.token)).await.unwrap_or(Err(IO)))
}
async fn collect(h:&Hub,key:&str)->Result<V,Fail>{
    let term=key.strip_prefix("term:").or_else(||key.bytes().all(|b|b.is_ascii_digit()).then_some(key));
    let id=if let Some(id)=term{
        if id.is_empty()||!id.bytes().all(|b|b.is_ascii_digit()){return Err(BAD)}
        let list=h.host.display(&h.auth.token).await.map_err(|_|GONE)?.0;
        let t=list.iter().find(|t|t["id"].to_string().trim_matches('"')==id).ok_or(GONE)?;
        text(t,"sessionId").to_owned()
    }else{key.strip_prefix("recent:").unwrap_or(key).to_owned()};
    let scope=id.clone();
    if tokio::task::spawn_blocking(move||history::policy::archived().is_none_or(|v|v.contains(&scope)))
        .await.map_err(|_|IO)?{return Err(GONE)}
    let q=HashMap::from([("id".into(),id.clone()),("limit".into(),"200".into())]);
    let (code,Json(v))=if structured::valid_id(&id){structured::run(h.clone(),q,None,true).await}
        else{history::serve(q,true,true).await};
    if code!=Code::OK||v["hidden"]==true||!v["messages"].is_array(){return Err(GONE)}
    Ok(v)
}

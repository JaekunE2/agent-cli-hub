use crate::{Hub,history::policy};
use axum::{extract::{State,Query,OriginalUri},http::{StatusCode as Code,HeaderMap},Json};
use serde_json::{json,Value as V};
use std::{collections::{HashMap,HashSet},sync::{Mutex,Arc}};
pub(crate) mod disk;
pub(crate) mod erase;
pub(crate) fn local(headers:&HeaderMap)->bool{
    crate::schedule_read::local(headers)&&!headers.contains_key("x-hub-relay-role")&&!headers.contains_key("cf-connecting-ip")
}
pub(crate) mod archive;
pub(crate) mod backup;
mod binding;
mod reference;
pub(crate) mod checks;
pub(crate) mod chains;
pub(crate) mod hooks;
pub(crate) mod traces;
pub(crate) use binding::{bind,available};
mod group;
pub(crate) mod metrics;
pub(crate) use group::{resources,assign_chat,assign_key};
mod titles;
mod favorites;
mod summary;
pub(crate) fn folder_index()->Result<V>{
    Ok(summary::cached(false)?.1.clone())
}
pub(crate) fn portable_index(raw:&V)->Result<V>{summary::build(raw,false)}
mod wiki;
pub(crate) use wiki::portable as portable_wiki;
pub(crate) use wiki::references as wiki_references;
mod routes;
pub(crate) use routes::{get,post,run};

type Params=HashMap<String,String>;
type Fail=(Code,&'static str);
type Result<T>=std::result::Result<T,Fail>;
type Reply=(Code,Json<V>);
const IO:Fail=(Code::SERVICE_UNAVAILABLE,"저장 파일을 확인할 수 없습니다. 기존 데이터를 유지했습니다.");
const CONFLICT:Fail=(Code::CONFLICT,"다른 곳에서 변경했습니다. 최신 내용을 다시 열어 주세요.");
const INVALID:Fail=(Code::BAD_REQUEST,"요청을 확인해 주세요.");
const NOT_FOUND:Fail=(Code::NOT_FOUND,"그룹을 찾을 수 없습니다.");
const DENIED:Fail=(Code::FORBIDDEN,"이 작업은 로컬 허브에서만 가능합니다.");
pub(crate) static WRITE:std::sync::RwLock<()>=std::sync::RwLock::new(());
const GROUPS:&str="session-groups.json";
const FAVS:&str="favorites.json";
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn list(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn now()->u64{crate::usage::millis() as u64}
fn cut(s:&str,n:usize)->String{
    let mut left=n;
    s.chars().take_while(|c|{let len=c.len_utf16();if left<len{return false}left-=len;true}).collect()
}
fn ident(s:&str)->bool{
    !s.is_empty()&&s.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-'))
}
fn session(k:&str)->bool{
    k.strip_prefix("sid:").is_some_and(|s|(4..=120).contains(&s.len())&&ident(s))||
    k.strip_prefix("term:").is_some_and(|s|((1..=9).contains(&s.len())&&s.bytes().all(|b|b.is_ascii_digit()))
        ||s.strip_prefix("app-").is_some_and(|v|v.len()==20&&v.bytes().all(|b|b.is_ascii_hexdigit())))
}
fn color(s:&str)->bool{s.len()==7&&s.starts_with('#')&&s[1..].bytes().all(|b|b.is_ascii_hexdigit())}
pub(crate) fn decorate(body:&mut V,known:Option<&String>,remote:bool){
    titles::apply(body);
    if let Some(terms)=body["terms"].as_array_mut(){
        if !remote{
            crate::workspace::display::annotate(terms,true);
            crate::history::model::annotate(terms);
        }
        for t in terms{crate::history::cost::annotate(t)}
    }
    if let Ok(g)=summary::cached(remote){
        body["groupRevision"]=json!(g.0);
        if known!=Some(&g.0){body["sessionGroups"]=g.1.clone()}
    }
    if let Some(f)=policy::load(FAVS).filter(|f|f.is_array()||f.is_null()){
        if let Ok(keys)=favorites::visible(&f,list(&body["terms"])){body["favs"]=keys}
    }
}

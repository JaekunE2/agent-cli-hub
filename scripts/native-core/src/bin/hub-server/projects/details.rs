use super::{V,Params,Reply,view::pick,json,StatusCode,Json,HeaderMap,Query,links};
use crate::{Hub,history::policy};
use axum::extract::{OriginalUri,State};
pub(crate) mod chats;
mod privacy;
pub(crate) mod verification;
mod activity;
mod leader;
pub(crate) mod reply;

fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn error(code:StatusCode,reason:&str)->Reply{(code,Json(json!({"error":reason})))}
fn failed()->Reply{error(StatusCode::SERVICE_UNAVAILABLE,"저장된 프로젝트 내역을 읽지 못했습니다.")}
fn missing()->Reply{error(StatusCode::NOT_FOUND,"프로젝트 또는 작업을 찾을 수 없습니다.")}
fn tag(v:&V)->String{crate::remote_rows::hash(v.to_string().as_bytes())}

pub(crate) async fn local(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return error(StatusCode::FORBIDDEN,"허브 연결을 확인하세요.")}
    read(h,uri.path(),q,false).await
}
pub(crate) async fn read(h:Hub,path:&str,q:Params,relay:bool)->Reply{
    let op=path.rsplit('/').next().unwrap_or_default().to_owned();
    let id=q.get("projectId").or_else(||q.get("project")).or_else(||if op=="file-snapshots"{q.get("id")}else{None}).cloned().unwrap_or_default();
    let task=q.get("taskId").or_else(||q.get("task")).cloned().unwrap_or_default();
    if id.is_empty()||id.len()>80||task.len()>320{return missing()}
    let terms=if op=="task-reply"||op=="leader"&&!q.get("compact").is_some_and(|n|n=="1"){
        match h.host.display(&h.auth.token).await{
            Ok((t,_))=>t,Err(_) if op=="leader"=>vec![],Err(_)=>return failed()
        }
    }else{vec![]};
    let auth=h.auth.clone();
    let result=tokio::task::spawn_blocking(move||{
        let _chat_lock=if op=="task-chat"{Some(crate::sessions::WRITE.read().map_err(|_|failed())?)}else{None};
        let data=policy::load("data/projects.json").ok_or_else(failed)?;
        let projects=if data.is_array(){&*data}else{&data["projects"]};
        let p=rows(projects).iter().find(|p|p["id"]==id).ok_or_else(missing)?;
        let link=&data["links"][&id];
        select::get(&op,p,link,&q,&task,relay,&terms,&data["hidden"],&auth.token)
    }).await;
    let (status,Json(mut value))=match result{
        Ok(Ok(v)) if path.ends_with("task-reply")=>reply::receipts(h.clone(),v).await,
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),
        Ok(Err(e))=>return e,Err(_)=>return failed()
    };
    privacy::filter(&mut value,&h.auth.token,relay);
    (status,Json(value))
}
mod select;

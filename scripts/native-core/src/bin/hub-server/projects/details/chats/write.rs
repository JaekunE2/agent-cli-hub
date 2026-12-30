use super::*;
mod begin;
mod edit;
mod finish;
mod save;
mod workspace;
pub(super) struct Run {
    task:crate::structured::task::Task,
    _lease:live::Lease,
    chat:String,
    id:String,
}
pub(crate) async fn local(State(h):State<Hub>,headers:HeaderMap,method:axum::http::Method,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return error(StatusCode::FORBIDDEN,"허브 PC에서 직접 요청하세요.")}
    let project=text(&b["projectId"]).to_owned();
    let task=text(&b["taskId"]).to_owned();
    if project.is_empty()||task.is_empty()||project.len()>80||task.len()>320{return missing()}
    let worker=h.clone();
    let result=tokio::spawn(async move{
        let token=worker.auth.token.clone();
        let ctx=(project,task);
        let head=ctx.clone();
        let terms=if workspace::actions(&b){
            worker.host.display(&token).await.map_err(|_|failed())?.0
        }else{vec![]};
        let (response,run)=tokio::task::spawn_blocking(move||
            workspace::request(&head,&b,method.as_str(),&token,&terms))
            .await.map_err(|_|failed())??;
        let Some(run)=run else{return Ok(response)};
        let result=run.task.run(&worker).await;
        let (response,_)=tokio::task::spawn_blocking(move||
            save::commit(&ctx,true,&V::Null,|_,_,link|finish::complete(link,&ctx.1,&run,result)))
            .await.map_err(|_|failed())??;
        crate::events::publish(&worker.bus,"projects",&json!({}));
        Ok::<_,Reply>(response)
    }).await;
    let mut value=match result{Ok(Ok(v))=>v,Ok(Err(r))=>return r,Err(_)=>return failed()};
    privacy::filter(&mut value,&h.auth.token,false);
    (if value["ok"]==false{StatusCode::BAD_GATEWAY}else{StatusCode::OK},Json(value))
}

fn key()->Checked<String>{crate::schedule_write::new_uuid().map_err(|_|failed())}
fn stamp()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}
fn invalid()->Reply{error(StatusCode::BAD_REQUEST,"채팅 요청의 CLI, 메시지와 요청 ID를 확인하세요.")}
fn list<'a>(l:&'a mut V,t:&str)->Checked<&'a mut Vec<V>>{
    let a=&mut l["subChats"][t];
    if a.is_null(){*a=json!([])}
    a.as_array_mut().ok_or_else(failed)
}

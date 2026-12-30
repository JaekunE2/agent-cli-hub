use super::*;
use crate::Hub;
use axum::extract::{State,Path as Id};
use std::{process::Command,time::Duration};
mod active;
pub(super) use active::busy;
mod prepare;
pub(crate) mod scheduled;
mod params;
mod command;
mod journal;
mod execute;
mod process;
mod output;
mod pin;
mod model;

struct Task{
    app:V,action:V,vars:V,before:V,row:V,command:Option<Command>,
    pin:Option<V>,lease:active::Lease,hub:Hub,timeout:Duration,target:Option<V>,
}
fn bad(msg:&str)->Fail{fail(Code::BAD_REQUEST,msg)}
fn conflict()->Fail{fail(Code::CONFLICT,"이 앱에서 이미 작업이 실행 중입니다.")}
fn now()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}

pub async fn run(h:HeaderMap,State(hub):State<Hub>,Id(id):Id<String>,Json(body):Json<V>)->Reply{
    local(&h)?;
    if !body.is_object()||body.as_object().unwrap().keys().any(|k|!matches!(&**k,"actionId"|"params")){
        return Err(bad("실행할 작업과 매개변수만 입력하세요."))
    }
    // A disconnected browser must not strand a reserved run without a worker.
    tokio::spawn(async move{
        let app=app(&id).await?;
        let action=prepare::choose(&app,&body)?;
        let target=if matches!(text(&action["kind"]),"agent"|"pipeline")&&!text(&action["prompt"]).trim().is_empty(){
            Some(link::ready(&hub,&app).await?)
        }else{None};
        let pin=pin::target(&hub,&app,&action,&target).await;
        let job=spawn_blocking(move||prepare::reserve(hub,app,action,target,pin,body,None)).await.map_err(|_|unavailable())??;
        let result=json!({"ok":true,"run":job.row});
        tokio::spawn(execute::run(job));
        Ok(Json(result))
    }).await.map_err(|_|unavailable())?
}
pub async fn cancel(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Reply{
    local(&h)?;
    active::request(&id,q.get("runId"))
}
pub(crate) fn recover_dots(hub:Hub,app:V,previous:&str)->Option<()>{
    let b=json!({"actionId":"start"});
    let action=prepare::choose(&app,&b).ok()?;
    let id=text(&app["id"]).to_owned();
    let unified=id=="ai-relay"||app["storeSource"]["manifestId"]=="ai-relay"&&app["type"]=="url"&&
        matches!(text(&app["entryUrl"]),"http://127.0.0.1:4792"|"http://127.0.0.1:4792/");
    let expected=if unified{"node launch.mjs"}else if id=="dots-relay"{"node launch.js"}else{return None};
    if action["kind"]!="command"||action["cmd"]!=expected||previous.is_empty()||*hub.stop.borrow(){return None}
    let mut job=prepare::reserve(hub,app,action,None,None,b,None).ok()?;
    // Verify the previous launch again under the new lease. Never race an explicit Stop.
    let same=disk::snapshot("app-runs.json").is_ok_and(|(_,d)|{
        let a=rows(&d[&id]);
        a.len()>=2&&a[0]["runId"]==job.row["runId"]&&a[1]["runId"]==previous&&
            a[1]["actionId"]=="start"&&a[1]["status"]=="ok"
    });
    if !same||*job.hub.stop.borrow(){
        job.row["status"]="cancelled".into();
        job.row["finishedAt"]=now().into();
        let _=journal::save(&job);
        return None
    }
    tokio::spawn(execute::run(job));
    Some(())
}

use super::*;
use axum::{extract::Path as Id,response::{IntoResponse,Response}};
use std::path::PathBuf;
mod job;
mod scan;
mod archive;
mod portable;
mod serve;
pub(crate) use job::clear;
pub use serve::{download,direct};

fn bad(msg:&str)->Fail{fail(Code::BAD_REQUEST,msg)}
fn job_id(q:&Params)->&str{q.get("jobId").map_or("",|id|id.trim())}

pub async fn info(h:HeaderMap,Id(id):Id<String>)->Reply{
    local(&h)?;
    let app=app(&id).await?;
    spawn_blocking(move||{
        let mut info=job::info(&app)?;
        let files=outputs::list(&app)?;
        let (views,data)=(rows(&files["views"]).len(),rows(&files["data"]).len());
        info["ok"]=json!(true);
        info["counts"]=json!({"views":views,"data":data});
        info["hasOutputs"]=json!(views+data>0);
        Ok(Json(info))
    }).await.map_err(|_|unavailable())?
}

pub async fn status(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Reply{
    local(&h)?;
    let job=job::find(&json!({"id":id}),job_id(&q))?;
    Ok(Json(json!({"ok":true,"job":job.view()})))
}

async fn prepare(id:String,b:V)->Result<(V,job::Job,package::Export),Fail>{
    let lease=package::Export::enter()?;
    let app=app(&id).await?;
    if !manifest::valid_id(&id){return Err(invalid())}
    spawn_blocking(move||{
        let job=job::begin(&app,&b)?;
        Ok((app,job,lease))
    }).await.map_err(|_|unavailable())?
}

fn run(app:V,job:job::Job,_lease:package::Export)->Result<(),Fail>{
    let file=std::panic::catch_unwind(std::panic::AssertUnwindSafe(||archive::build(&app,&job)))
        .unwrap_or_else(|_|Err(unavailable()));
    job.finish(file)
}

pub async fn start(h:HeaderMap,Id(id):Id<String>,Json(b):Json<V>)->Reply{
    local(&h)?;
    if !b.is_object()||["includeOutputs","browserOnly"].iter().any(|k|b.get(*k).is_some_and(|v|!v.is_boolean()))
        ||b.get("destDir").is_some_and(|v|!v.is_string()){return Err(bad("내보내기 옵션을 확인하세요."))}
    let (app,job,lease)=prepare(id,b).await?;
    let state=job.view();
    spawn_blocking(move||run(app,job,lease));
    Ok(Json(json!({"ok":true,"job":state})))
}

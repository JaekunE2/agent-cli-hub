use super::*;

fn response(job:job::Job)->Result<Response,Fail>{
    let bytes=job.bytes()?;
    let info=job.view();
    let name=text(&info["fileName"]);
    if !name.ends_with(".zip")||!name.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-. ".contains(&b)){
        return Err(unavailable())
    }
    let filename=format!("attachment; filename=\"{name}\"");
    Ok(([("content-type","application/zip"),("content-disposition",filename.as_str()),
        ("cache-control","no-store"),("x-content-type-options","nosniff")],bytes).into_response())
}

pub async fn download(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Result<Response,Fail>{
    local(&h)?;
    let app=app(&id).await?;
    spawn_blocking(move||response(job::find(&app,job_id(&q))?)).await.map_err(|_|unavailable())?
}

pub async fn direct(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Result<Response,Fail>{
    local(&h)?;
    let include=q.get("includeOutputs").is_some_and(|s|matches!(s.as_str(),"1"|"true"));
    let (app,job,lease)=prepare(id,json!({"includeOutputs":include,"browserOnly":true})).await?;
    spawn_blocking(move||{
        run(app,job.clone(),lease)?;
        response(job)
    }).await.map_err(|_|unavailable())?
}

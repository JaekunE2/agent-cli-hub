use super::*;
mod save;
pub(super) use save::recover;

pub(super) fn reserve(file:sessions::disk::File,mut data:V,i:usize,j:usize,prompt:V,b:&V)->Output{
    let manual=b["_manualLocal"]==true;
    let p=&data["projects"][i];
    let t=&p["tasks"][j];
    let cfg=settings::api(&t["apiExecution"]).ok_or_else(||deny(INVALID))?;
    if !t["writePaths"].as_array().is_some_and(Vec::is_empty){
        return Err(conflict("API 실행에는 읽기 전용 작업 범위를 선택하세요."))
    }
    if cfg["agent"]=="claude-api"&&!manual{
        return Err(deny((StatusCode::FORBIDDEN,"Claude API 작업은 허브 PC에서 직접 시작하세요.")))
    }
    let folder=writer::folder(p,t).filter(|v|crate::library::files::directory(v).ok()==Some(true))
        .ok_or_else(||conflict("작업 폴더를 확인하세요."))?;
    approved::verify(&data,p,t,folder.to_str().ok_or_else(||deny(INVALID))?)?;
    let id=crate::schedule_write::new_uuid().map_err(|_|deny(IO))?;
    let spec=json!({"agent":cfg["agent"],"manualLocal":manual,"model":cfg["model"],"serverId":cfg["serverId"],"effort":cfg["effort"],
        "projectId":p["id"],"taskId":t["id"],"cwd":folder,"deliveryId":id,"text":prompt});
    data["projects"][i]["tasks"][j]["nativeLaunch"]=json!({"runId":id,"apiAttemptId":id,
        "agent":cfg["agent"],"model":cfg["model"],"effort":cfg["effort"],"at":now(),"source":"task"});
    if b["_automatic"]==true{data["projects"][i]["tasks"][j]["nativeLaunch"]["automatic"]=json!(true)}
    let _lock=sessions::WRITE.write().map_err(|_|deny(IO))?;
    file.save(&data).map_err(deny)?;
    store::invalidate();
    Ok(spec)
}
pub(super) async fn start(h:Hub,spec:V)->Output{
    let card=view::pick(&spec,"projectId taskId deliveryId");
    let (code,Json(reply))=crate::structured::project_chat(h.clone(),spec).await;
    let accepted=code.is_success()&&reply["delivery"]=="accepted"&&reply["id"].is_string();
    let stored=accepted.then(||reply["id"].clone());
    let confirm=reply["delivery"]=="not-sent";
    let out=spawn_blocking(move||save::finish(&h,&card,stored,confirm)).await.map_err(|_|unknown())?
        .map_err(|_|unknown())?;
    if accepted||out["apiChatId"].is_string(){return Ok(out)}
    if confirm{Err((code,Json(reply)))}else{Err(unknown())}
}

use super::*;
use crate::archive;
use axum::response::{IntoResponse,Response};
mod serve;
mod failure;
fn apps()->Option<V>{
    crate::native_events::feed::read(std::path::Path::new("data/apps.json")).ok()?
}
fn history<'a>(r:&V,cache:&'a mut Option<V>)->&'a V{
    if !r["appOutput"].is_null(){return &V::Null}
    cache.get_or_insert_with(||crate::native_events::feed::read(
        std::path::Path::new("data/app-runs.json")).ok().flatten().unwrap_or_default())
}
pub fn attach(body:&mut V,runs:&[V],list:bool){
    if list{body["capabilities"]["appOutputRetention"]=archive::retention()}
    let Some(items)=body["items"].as_array_mut()else{return};
    let mut selected:HashMap<&str,&V>=HashMap::new();
    for r in runs{
        if r["targetSnapshot"]["appId"].is_string()&&(r["status"]=="succeeded"||r["reason"]=="APP_FAILED"){
            if let Some(id)=r["id"].as_str(){selected.insert(id,r);}
        }
    }
    if selected.is_empty(){return}
    let mut store=None;
    let mut cache=None;
    for entry in items{
        let row=if list{&mut entry["lastRun"]}else{entry};
        let Some(r)=row["id"].as_str().and_then(|id|selected.get(id))else{continue};
        if r["reason"]=="APP_FAILED"{failure::attach(row,r,&mut cache);continue}
        let data=store.get_or_insert_with(||apps().unwrap_or_default());
        row["appOutputStatus"]=json!("unavailable");
        let Some(info)=archive::lookup(data,r,history(r,&mut cache))else{continue};
        row["appOutputStatus"]=info["status"].clone();
        if info["status"]=="live"{
            row["hasAppOutput"]=json!(true);
            if info["skipped"].is_string(){row["appOutputSkipped"]=info["skipped"].clone()}
        }else if info["status"]=="archived"{
            row["hasAppOutput"]=json!(true);
            row["appOutputExpiresAt"]=info["expiresAt"].clone();
        }
    }
}
pub async fn result(h:HeaderMap,Path((id,run)):Path<(String,String)>,Query(q):Query<Params>)->Response{
    if !local(&h){return (StatusCode::FORBIDDEN,Json(json!({"code":"LOCAL_REQUIRED","error":"Local access required"}))).into_response()}
    let Ok(permit)=LIMIT.try_acquire()else{return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"code":"SCHEDULE_UNAVAILABLE","error":"Schedule service is unavailable"}))).into_response()};
    let read=tokio::task::spawn_blocking(move||{
        let _permit=permit;
        let data=load()?;
        let row=data["runs"].as_array()?.iter().find(|r|r["id"]==run&&r["scheduleId"]==id)?;
        archive::verified(&apps()?,row,history(row,&mut None))
    }).await;
    match read{
        Ok(Some((bytes,ext)))=>serve::send(bytes,&ext,&h,q.get("dl").is_some_and(|v|v=="1")),
        Ok(None)=>(StatusCode::NOT_FOUND,Json(json!({"error":"Scheduled result no longer available"}))).into_response(),
        Err(_)=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"code":"SCHEDULE_UNAVAILABLE","error":"Schedule service is unavailable"}))).into_response()
    }
}

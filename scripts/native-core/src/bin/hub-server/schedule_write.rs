use super::{Hub,events,schedule_read as db,schedule_preview::input};
use axum::{extract::{Path,State,Request},http::StatusCode as Status,Json};
use serde_json::{json,Value as V};
use crate::schedule::{fields::{self,Problem},iso,storage,view};
mod edit;
mod target;
pub(crate) use target::uuid as new_uuid;
mod bound;
mod triggers;
mod manual;
pub use manual::{run,recover,start,confirm,watch};
type Reply=(Status,Json<V>);
type Result<T>=std::result::Result<T,Problem>;
const BUSY:Problem=("SCHEDULE_UNAVAILABLE","Schedule service is unavailable");
const CONFLICT:Problem=("SCHEDULE_CONFLICT","Schedule revision or state changed");
const DISABLED:Problem=("SCHEDULE_UNAVAILABLE","이 허브에서는 예약을 실행하거나 변경할 수 없습니다.");
static WRITE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
pub async fn create(State(h):State<Hub>,req:Request)->Reply{
    write(h,None,"create",req).await
}
pub async fn change(State(h):State<Hub>,Path(id):Path<String>,req:Request)->Reply{
    let op=if req.uri().path().ends_with("/resume"){"resume"}
        else if req.uri().path().ends_with("/hold"){"hold"}
        else{match req.method().as_str(){"PATCH"=>"update","DELETE"=>"archive",_=>"pause"}};
    write(h,Some(id),op,req).await
}
async fn write(h:Hub,id:Option<String>,op:&'static str,req:Request)->Reply{
    if !crate::instance::enabled(h.port,"CCD_SCHEDULES"){return respond(Err(DISABLED))}
    let body=match input(req,op).await{Ok(v)=>v,Err(e)=>return e};
    let t=&body["target"];
    let info=if matches!(op,"update"|"resume")||op=="hold"&&body["held"]==false||t["sessionId"].is_string()||t["termId"].is_string(){
        h.host.info(&h.auth.token).await.unwrap_or_default()
    }else{V::Null};
    let guard=WRITE.lock().await;
    respond(tokio::task::spawn_blocking(move||{
        let _guard=guard;
        commit(&h,id.as_deref(),op,&body,info["terms"].as_array().map_or(&[],Vec::as_slice))
    }).await.unwrap_or(Err(BUSY)))
}
fn respond(result:Result<Reply>)->Reply{
    match result{
        Ok(resp)=>resp,
        Err((code,msg))=>{
            let status=match code{
                "SCHEDULE_UNAVAILABLE"=>Status::SERVICE_UNAVAILABLE,
                "SCHEDULE_MISSING"|"TARGET_MISSING"=>Status::NOT_FOUND,
                "SCHEDULE_CONFLICT"|"SCHEDULE_LIMIT"|"SCHEDULE_DUE"|"SCHEDULE_HELD"|"SCHEDULE_IN_FLIGHT"=>Status::CONFLICT,
                _=>Status::BAD_REQUEST
            };
            (status,Json(json!({"error":msg,"code":code})))
        }
    }
}
fn commit(h:&Hub,id:Option<&str>,op:&str,body:&V,terms:&[V])->Result<Reply>{
    let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
    let now=crate::usage::millis();
    if op=="archive"&&data["runs"].as_array().ok_or(BUSY)?.iter().any(|r|
        r["scheduleId"].as_str()==id&&(r["reason"]=="WORKER_UNCERTAIN"||
            r["nativeDelivery"]==true&&matches!(r["status"].as_str(),Some("starting"|"running")))){
        return Err(("SCHEDULE_IN_FLIGHT","Confirm the current run before archiving"))
    }
    let (mut item,changed)=edit::apply(&mut data,id,op,body,now,terms)?;
    if changed&&op!="hold"&&item["nativeFolder"]==true&&item["state"]=="active"{
        if !h.host.schedule_launch{return Err(BUSY)}
        target::runner(&item["target"])?;
    }
    if changed&&!matches!(op,"archive"|"pause"|"hold"){triggers::initialize(&mut data,&mut item,terms,h.port)?}
    if changed&&op=="hold"&&item["held"]==false&&item["state"]=="active"&&item["trigger"]["kind"]=="event"{
        // Refresh the cursor only. Releasing a hold must not rebind its event source.
        item.as_object_mut().ok_or(BUSY)?.remove("eventPending");
        match triggers::poll(&data,&item,true,terms,h.port){
            Ok(result) if result["waiting"]!=true=>triggers::update(&mut item,&result),
            _=>{
                item["eventBaselineRequired"]=true.into();
                item["eventError"]="재개 기준을 확인할 때까지 전달을 보류합니다.".into();
            }
        }
        let row=data["schedules"].as_array_mut().ok_or(BUSY)?.iter_mut().find(|s|s["id"]==item["id"]).ok_or(BUSY)?;
        *row=item.clone();
    }
    if changed{edit::save(h,&mut data,version,&item,op,now)?;manual::changed()}
    Ok((if id.is_none(){Status::CREATED}else{Status::OK},
        Json(json!({"item":view::item(&item,true),"seq":data["seq"]}))))
}

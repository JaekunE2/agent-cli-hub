use super::*;
use crate::store::action::scheduled;
pub(super) fn prepare(item:&V,row:&mut V,event:Option<&V>)->Result<String>{
    let info=scheduled::identity(&item["target"]).ok_or(("TARGET_MISSING","예약할 앱을 확인하세요."))?;
    if item["nativeAppKey"]!=info["key"]{
        return Err(("TARGET_UNAVAILABLE","앱 동작이 변경되었습니다. 예약 설정을 다시 저장하세요."))
    }
    row["nativeApp"]=true.into();
    for k in ["actionLabel","appName"]{row["targetSnapshot"][k]=info[k].clone()}
    if let Some(e)=event.filter(|e|!e["eventData"].is_null()){
        if row["retryOf"].is_null(){row["trigger"]="event".into()}
        row["eventData"]=e["eventData"].clone();
        if !e["parentRunId"].is_null(){
            row["parentRunId"]=e["parentRunId"].clone();
            row["parentScheduleId"]=item["trigger"]["target"].clone();
        }
    }
    Ok(String::new())
}
pub(super) async fn start(h:Hub,item:V,id:String)->Result<Reply>{
    let app=h.clone();
    let run=id.clone();
    let result=tokio::task::spawn_blocking(move||scheduled::begin(app,&item,&run)).await;
    let event=match result{
        Ok(Ok(()))=>json!({"status":"running"}),
        Ok(Err(code))=>json!({"status":"failed","reason":code}),
        Err(_)=>V::Null
    };
    let response=reconcile::update(&h,id.into(),event).await;
    recover(h);
    response
}
pub(super) fn apply(r:&mut V,event:&V)->Result<bool>{
    if event["status"]=="running"{
        if r["status"]=="running"{return Ok(false)}
        r["status"]="running".into();
        r["deliveredAt"]=now().into();
        return Ok(true)
    }
    if !matches!(event["status"].as_str(),Some("succeeded"|"failed"|"cancelled")){
        r["status"]="interrupted".into();r["reason"]="WORKER_UNCERTAIN".into()
    }else{
        r["status"]=event["status"].clone();
        r["reason"]=event["reason"].clone();
        if event["status"]=="failed"&&event["reason"]=="APP_FAILED"&&event["errorSummary"].is_string(){
            r["errorSummary"]=event["errorSummary"].clone();
        }
        if event["appOutput"].is_object(){r["appOutput"]=event["appOutput"].clone()}
    }
    let end=now();
    r["finishedAt"]=iso(end).map_err(|_|BUSY)?.into();
    r["durationMs"]=(end-ms(&r["startedAt"]).ok_or(BUSY)?).max(0).into();
    Ok(true)
}


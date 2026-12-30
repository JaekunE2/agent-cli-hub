use super::*;
pub async fn confirm(State(h):State<Hub>,Path(id):Path<String>,req:Request)->Reply{
    if !crate::instance::enabled(h.port,"CCD_SCHEDULES"){return respond(Err(DISABLED))}
    let b=match input(req,"confirmEnded").await{Ok(v)=>v,Err(e)=>return e};
    let guard=WRITE.lock().await;
    respond(tokio::task::spawn_blocking(move||{
        let _guard=guard;
        let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
        let item=data["schedules"].as_array().ok_or(BUSY)?.iter()
            .find(|s|s["id"]==id&&s["revision"]==b["revision"]).ok_or(CONFLICT)?.clone();
        let runs=data["runs"].as_array_mut().ok_or(BUSY)?;
        let row=runs.iter_mut().find(|r|r["id"]==b["runId"]&&r["scheduleId"]==id&&
            r["nativeDelivery"]==true&&r["status"]=="interrupted"&&r["reason"]=="WORKER_UNCERTAIN").ok_or(CONFLICT)?;
        row["reason"]=json!("USER_CONFIRMED_END");
        edit::persist(&h,&mut data,version,&item,vec![b["runId"].clone()])?;
        Ok((Status::OK,Json(json!({"seq":data["seq"]}))))
    }).await.unwrap_or(Err(BUSY)))
}

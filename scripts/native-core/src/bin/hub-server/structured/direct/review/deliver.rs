use super::*;
async fn enqueue(h:&Hub,b:&V,id:String,prompt:String)->Result<()>{
    if binding::current(h,b).await?!=*b{return Err(CONFLICT)}
    let mut req=json!({"termId":b["termId"],"text":prompt,"sessionId":b["sessionId"]});
    if !b["projectTask"].is_null(){
        req["projectId"]=b["projectTask"]["projectId"].clone();
        req["taskId"]=b["projectTask"]["taskId"].clone();
        req["mode"]=json!("after");
        req["requestId"]=json!(id);
        let (status,Json(v))=crate::projects::details::reply::post(h.clone(),req).await;
        if status.is_success()&&matches!(text(&v["state"]),"queued"|"accepted"){return Ok(())}
    }else{
        let mut body=json!({"id":b["termId"],"expectedStartedAt":b["expectedStartedAt"],
            "text":req["text"],"deliveryId":id,"submit":true,"afterTurn":true,
            "queueIfBusy":true,"waitForReady":true});
        if b["sessionId"].is_string(){body["expectedSessionId"]=b["sessionId"].clone()}
        let (status,Json(v))=crate::chat::run(h.clone(),"send",body,false).await;
        if status.is_success()&&v["ok"]==true&&v["queueState"]!="skipped"{return Ok(())}
    }
    Err(CONFLICT)
}

pub async fn mark(h:&Hub,r:&V,state:&'static str)->Result<()>{
    let mut row=r.clone();
    row["mainReview"]=json!(state);
    spawn_blocking(move||history::save(row,false)).await.map_err(|_|IO)??;
    jobs::review_state(text(&r["jobId"]),state);
    history::publish(h,r);
    Ok(())
}
pub(super) async fn finish(h:Hub,b:V,q:String,mut rows:Vec<V>){
    let mut ready=Vec::new();
    for r in rows.drain(..){
        if mark(&h,&r,"collecting").await.is_ok(){ready.push(r)}
    }
    if ready.is_empty()||*h.stop.borrow(){return}
    let (id,prompt)=compose::parts(&q,&ready,&h.auth.token);
    let state=if enqueue(&h,&b,id,prompt).await.is_ok(){"queued"}else{"blocked"};
    for row in ready{let _=mark(&h,&row,state).await;}
}

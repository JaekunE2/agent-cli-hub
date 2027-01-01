use super::*;
mod command;

pub(super) async fn apply(h:&Hub,t:&V,spec:&V)->Result<(V,bool)>{
    let cmd=command::make(spec)?;
    if !t["remoteRun"].is_null()||t["directBusy"]==true||t["startupHandling"]==true||
        t["dispatchPending"]==true||t["restoring"]==true||t["research"]==true{return Err(stale())}
    let req=json!({"id":t["id"],"expectedStartedAt":t["startedAt"],"expectedSessionId":t["sessionId"],
        "text":cmd,"submit":true,"nativeSlash":true,"waitForReady":true,"queueIfBusy":false});
    let (status,Json(sent))=crate::chat::run(h.clone(),"send",req,false).await;
    if !status.is_success()||sent["ok"]!=true{return Err((status,Json(sent)))}
    // An accepted PTY write is not confirmation that Codex accepted the model or effort.
    for ms in [140,220,320,450,550,650,850]{
        tokio::time::sleep(std::time::Duration::from_millis(ms)).await;
        let mut now=host::inspect(h,text(&t["id"])).await?;
        if !now["exited"].is_null()||["sessionId","startedAt","pid","generation","agent"].iter().any(|k|t[*k]!=now[*k]){
            return Err(stale())
        }
        if now["lastOutputAt"]==t["lastOutputAt"]{continue}
        if now["modelObserved"]!=true{
            let Some((seen,pending))=h.host.confirm_model(&h.auth.token,&now,&cmd).await else{continue};
            if pending{
                if ms==850{return Err(skip("터미널에 /model 명령이 남아 있습니다. 명령을 확인한 뒤 Enter를 눌러 적용하세요."))}
                continue
            }
            if !seen["model"].is_string(){continue}
            for k in ["model","effort"]{now[k]=seen[k].clone()}
        }
        if ["model","effort"].iter().all(|k|text(&spec[*k]).is_empty()||now[*k]==spec[*k]){
            if spec["serviceTier"].is_string(){now["serviceTier"]=spec["serviceTier"].clone()}
            return Ok((resume::public(&now),true))
        }
    }
    Err(skip("Codex에서 모델 변경을 확인하지 못했습니다. 터미널의 모델과 지원하는 추론 강도를 확인하세요."))
}

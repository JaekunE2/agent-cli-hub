use super::*;
pub(super) fn request(b:&V)->Result<String>{
    let s=text(&b["followUp"]).trim();
    if s.len()>256000||s.chars().any(|c|c.is_control()&&!matches!(c,'\r'|'\n'|'\t')){
        return Err(skip("이어갈 요청의 길이와 내용을 확인하세요."))
    }
    if !s.is_empty(){return Ok(s.into())}
    Ok(if b["cont"]==true||b["workHandoff"]==true{"계속 진행해".into()}else{String::new()})
}
pub(super) async fn handoff(h:&Hub,b:&V,mut spec:V,account:V,prompt:String,remote:bool)->Result<V>{
    if b["account"]=="auto"||b["account"].is_null(){
        return Err(skip("다른 CLI로 대화를 전달하려면 대상 계정을 직접 선택하세요."))
    }
    spec["targetAgent"]=spec["kind"].take();
    spec["id"]=b["sessionId"].clone();
    if b["workHandoff"]==true{
        spec["workHandoff"]=true.into();
        if let Some(path)=b.get("artifactPath"){spec["artifactPath"]=path.clone()}
    }
    spec["prompt"]=json!(prompt);
    let (status,Json(mut v))=crate::history::branches::run(h.clone(),false,spec,remote).await;
    if !status.is_success(){return Err((status,Json(v)))}
    v["followUpSubmitted"]=json!(v.get("deliveryError").is_none());
    v["account"]=account;
    v["crossAgent"]=true.into();
    v["crossPlatform"]=true.into(); // Existing clients must not reuse the parent history.
    Ok(v)
}
pub(super) async fn send(h:&Hub,out:&mut V,prompt:String){
    let term=&out["term"];
    if let Ok(uid)=crate::schedule_write::new_uuid(){
        let req=json!({"id":term["id"],"expectedStartedAt":term["startedAt"],"text":prompt,
            "expectedSessionId":term["sessionId"],"submit":true,"waitForReady":true,
            "queueIfBusy":true,"deliveryId":uid});
        let (status,Json(r))=crate::chat::run(h.clone(),"send",req,false).await;
        if status.is_success()&&r["ok"]==true{out["continued"]=true.into();return}
    }
    out["deliveryError"]="계정은 전환됐지만 추가 요청 전달을 확인하지 못했습니다. 채팅에서 전송 상태를 확인하세요.".into();
}

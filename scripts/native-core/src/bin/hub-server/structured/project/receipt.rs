use super::*;

pub(super) fn chat_id(delivery:&str)->String{
    let tag=digest(format!("project-chat-v1:{delivery}").as_bytes());
    format!("chat-{}-{}-{}-{}-{}",&tag[..8],&tag[8..12],&tag[12..16],&tag[16..20],&tag[20..32])
}

pub(super) fn keys(spec:&V)->Result<(String,String)>{
    let valid=|k:&str|{
        let value=text(&spec[k]);
        !value.trim().is_empty() && value.len()<=256 && !value.chars().any(char::is_control)
    };
    let s=text(&spec["text"]);
    let registered=match text(&spec["agent"]){
        "local"=>valid("serverId")&&valid("model"),
        "claude-api"=>spec["manualLocal"]==true&&spec["serverId"].is_null()&&spec["model"].is_string(),
        _=>false
    };
    if !registered || s.trim().is_empty() || s.encode_utf16().count()>100000 ||
       !["projectId","taskId","deliveryId"].into_iter().all(valid){
        return Err(bad("프로젝트 작업과 전송 정보를 확인하세요."))
    }
    let id=chat_id(text(&spec["deliveryId"]));
    let body=json!([spec["projectId"],spec["taskId"],spec["cwd"],spec["serverId"],spec["model"],spec["effort"],s]);
    Ok((id,digest(body.to_string().as_bytes())))
}

pub(super) fn previous(id:&str,hash:&str)->Result<Option<Reply>>{
    use crate::history::policy;
    if policy::read().ok_or(IO)?.hidden.contains(id)||policy::archived().ok_or(IO)?.contains(id){
        return Err(CONFLICT)
    }
    let Some(doc)=disk::file(id)?.read()? else{return Ok(None)};
    if doc["id"]!=id || !doc["projectReceipt"].is_string() || !hash.is_empty() && doc["projectReceipt"]!=hash ||
        doc["projectReadOnly"]!=true ||
        doc["agent"]!="local"&&!target::claude(&doc) || rows(&doc["messages"]).is_empty(){return Err(CONFLICT)}
    let info=disk::summary(&doc,runtime::active(id)?.is_some());
    Ok(Some((Code::OK,Json(json!({"id":id,"delivery":"accepted","status":info["status"],
        "projectId":doc["projectId"],"taskId":doc["taskId"],"revision":rows(&doc["messages"]).len()})))))
}

#[test]
fn retry_reuses_task_identity_but_detects_changed_input(){
    let mut spec=json!({"projectId":"p","taskId":"t","deliveryId":"d","agent":"local",
        "model":"m","serverId":"s","text":"one"});
    let a=keys(&spec).unwrap();
    assert_eq!(keys(&spec).unwrap(),a);
    spec["text"]=json!("two");
    let b=keys(&spec).unwrap();
    assert_eq!(a.0,b.0);
    assert_ne!(a.1,b.1);
    spec["agent"]=json!("codex");
    assert!(keys(&spec).is_err());
}

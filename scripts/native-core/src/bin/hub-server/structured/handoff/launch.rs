use super::*;
use crate::schedule::storage::digest;

pub async fn start(h:Hub,source:V,b:V,follow:String)->Result<V>{
    let token=h.auth.token.clone();
    let (spec,prompt)=spawn_blocking(move||{
        let (agent,account)=payload::target(text(&b["account"]))?;
        let cwd=config::folder(&source["cwd"])?;
        let prompt=payload::prompt(&source,&follow,&token)?;
        if prompt.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\r'|'\t')){return Err(UNSUPPORTED)}
        let mut spec=json!({"kind":agent,"account":account,"cwd":cwd,
            "skipPermissions":false,"rememberPreferences":false});
        cli::options(&mut spec,&b)?;
        let stamp=json!([source["id"],source["messages"].as_array().map(Vec::len),spec,prompt]);
        spec["launchId"]=json!(format!("handoff-{}",digest(stamp.to_string().as_bytes())));
        Ok((spec,prompt))
    }).await.map_err(|_|IO)??;
    if spec["kind"]=="agy" && !h.dashboard.agy{return Err(UNSUPPORTED)}
    let (code,Json(term))=crate::launch::run(h.clone(),spec.clone(),true,false,false).await;
    if !code.is_success() || term["ok"]!=true || !term["id"].is_string() || !term["startedAt"].is_u64(){
        return Err((Code::CONFLICT,"CLI를 열 수 없습니다. 선택한 계정과 터미널 상태를 확인하세요."))
    }
    let session=text(&term["sessionId"]);
    let mut body=json!({"id":term["id"],"expectedStartedAt":term["startedAt"],"text":prompt,
        "submit":true,"waitForReady":true,"queueIfBusy":true,
        "deliveryId":format!("context-{}",text(&spec["launchId"]))});
    if !session.is_empty(){body["expectedSessionId"]=json!(session)}
    let (status,Json(reply))=crate::chat::run(h,"send",body,false).await;
    let mut result=json!({"ok":true,"term":term,"account":{"id":spec["account"],"agent":spec["kind"]},
        "convertedSessionId":session});
    if !status.is_success() || reply["ok"]!=true {
        result["deliveryError"]=json!("CLI가 열렸지만 대화 전달을 확인하지 못했습니다. 해당 터미널에서 접수 여부를 확인하세요.");
    }
    Ok(result)
}

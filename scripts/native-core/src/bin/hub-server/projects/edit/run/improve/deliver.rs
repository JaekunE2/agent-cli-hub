use super::*;
fn failed(b:&V,msg:&V,maybe:bool)->V{
    let state=if maybe{"uncertain"}else if text(&b["taskId"]).is_empty(){"failed"}else{"waiting"};
    let message=if maybe{"실행 결과를 확인하지 못했습니다. 카드의 세션을 먼저 확인하세요."}
        else{msg.as_str().unwrap_or("카드의 상태를 확인하세요.")};
    json!({"state":state,"error":message.chars().take(400).collect::<String>()})
}
pub(super) async fn run(h:Hub,job:V,b:&V)->V{
    if *h.stop.borrow()||!h.host.project{return failed(b,&json!("허브와 터미널 연결을 확인하세요."),false)}
    let response=match dispatch(h.clone(),job).await{
        Ok(v)=>v,
        Err((s,Json(e)))=>return failed(b,&e["error"],e["delivery"]=="unconfirmed"||s.is_server_error())
    };
    let api=response["apiChatId"].is_string();
    let mut out=json!({});
    out[if api{"apiChatId"}else{"termId"}]=response["id"].clone();
    if response["existing"]!=true{
        out["state"]=json!(if api{"sent"}else{"queued"});
        return out
    }
    if text(&b["taskId"]).is_empty(){return failed(b,&V::Null,true)}
    let mut reply=view::pick(b,"projectId taskId requestId");
    reply["text"]=b["prompt"].clone();
    reply["mode"]=json!("after");
    reply["termId"]=out["termId"].clone();
    reply["sessionId"]=response[if api{"apiChatId"}else{"sessionId"}].clone();
    let (code,Json(r))=crate::projects::details::reply::post(h,reply).await;
    if !code.is_success(){return failed(b,&r["error"],code.is_server_error()||r["state"]=="uncertain")}
    out["state"]=match text(&r["state"]){
        "accepted"|"sent"=>json!("sent"),"queued"=>json!("queued"),_=>return failed(b,&r["error"],true)
    };
    out
}

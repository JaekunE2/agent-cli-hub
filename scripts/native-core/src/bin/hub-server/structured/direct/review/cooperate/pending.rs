use super::*;

// Wait only for an unchanged, positively confirmed PTY entry. An edit, removal,
// session switch or lost receipt cannot trigger disclosure of the original text.
pub(super) async fn confirmed(h:&Hub,b:&V,id:&V)->bool{
    if !id.as_str().is_some_and(|s|s.starts_with("delivery-")){return false}
    let mut stop=h.stop.subscribe();
    let mut req=json!({"term":b["termId"],"expectedStartedAt":b["expectedStartedAt"]});
    if b["sessionId"].is_string(){req["expectedSessionId"]=b["sessionId"].clone()}
    let start=tokio::time::Instant::now();
    let mut ms=200;
    while !*stop.borrow() && start.elapsed()<Duration::from_secs(7200){
        let (code,Json(list))=crate::chat::run(h.clone(),"list",req.clone(),false).await;
        if !code.is_success()||list["live"]!=true{return false}
        if let Some(r)=rows(&list["receipts"]).iter().find(|v|v["id"]==*id){
            return r["revision"]==1 && r["state"]=="confirmed"
        }
        if !rows(&list["items"]).iter().any(|v|v["id"]==*id&&v["revision"]==1&&
            v["otherSession"]!=true&&v["state"]!="not-sent"){return false}
        tokio::select!{
            _=stop.changed()=>return false,
            _=tokio::time::sleep(Duration::from_millis(ms))=>{}
        }
        ms=(ms*2).min(5000);
    }
    false
}

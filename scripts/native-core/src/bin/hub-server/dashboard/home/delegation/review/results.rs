use super::*;
type Review=(usize,Target,std::result::Result<String,(StatusCode,&'static str)>);

pub(super) async fn record_results(h:&Hub,row:&V,list:Vec<Review>,started:u64)->Result<()>{
    let id=text(&row["id"]);
    let mut ok=false;
    let mut lines=vec![];
    let mut history_ok=true;
    let ms=now().saturating_sub(started);
    for (i,target,result) in list{
        let done=result.is_ok();
        let reply=result.unwrap_or_else(|e|e.1.to_owned()).chars().take(6000).collect::<String>();
        ok|=done;
        lines.push(format!("@{}: {reply}",target.label));
        if row["termId"]==""&&row["sessionId"]==""{continue}
        let item=json!({"id":format!("dc-{id}-{i}"),"sessionId":row["sessionId"],"termId":row["termId"],
            "ts":started,"ms":ms,"status":if done{"done"}else{"error"},"ok":done,"cooperation":true,
            "agent":if target.local{"local"}else{target.label.as_str()},"accountLabel":target.label,
            "reply":if done{reply.as_str()}else{""},"error":if done{""}else{reply.as_str()},
            "question":row["question"],"afterIndex":-1});
        history_ok&=crate::structured::record_review(h,item).await.is_ok();
    }
    if lines.is_empty(){return Err(CONFLICT)}
    let body=lines.join("\n\n");
    records::set(h,id,json!({"ms":ms,"status":if ok{"done"}else{"error"},"historySaved":history_ok,
        "reply":if ok{body.as_str()}else{""},"error":if ok{""}else{body.as_str()}}))
}

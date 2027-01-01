use super::*;
type Review=(String,bool,std::result::Result<String,(StatusCode,&'static str)>);

pub(super) async fn record_results(h:&Hub,row:&V,list:Vec<Review>,started:u64)->Result<()>{
    let id=text(&row["id"]);
    let mut children=vec![];
    let mut done_count=0;
    let mut lines=vec![];
    let mut history_ok=true;
    let ms=now().saturating_sub(started);
    for (i,(label,local,result)) in list.into_iter().enumerate(){
        let done=result.is_ok();
        let reply=result.unwrap_or_else(|e|e.1.to_owned()).chars().take(6000).collect::<String>();
        done_count+=usize::from(done);
        let child=format!("dc-{id}-{i}");
        children.push(json!({"id":child,"parentId":id,"agent":label,"status":if done{"done"}else{"error"},
            "error":if done{""}else{reply.as_str()}}));
        lines.push(format!("@{label}: {reply}"));
        if row["termId"]==""&&row["sessionId"]==""{continue}
        let item=json!({"id":child,"sessionId":row["sessionId"],"termId":row["termId"],
            "ts":started,"ms":ms,"status":if done{"done"}else{"error"},"ok":done,"cooperation":true,
            "agent":if local{"local"}else{label.as_str()},"accountLabel":label,
            "reply":if done{reply.as_str()}else{""},"error":if done{""}else{reply.as_str()},
            "question":row["question"],"afterIndex":-1});
        history_ok&=crate::structured::record_review(h,item).await.is_ok();
    }
    if lines.is_empty(){return Err(CONFLICT)}
    let body=lines.join("\n\n");
    let failed=children.len()-done_count;
    let status=if failed==0{"done"}else if done_count==0{"error"}else{"partial"};
    records::set(h,id,json!({"ms":ms,"status":status,"historySaved":history_ok,
        "children":children,"counts":{"done":done_count,"failed":failed},
        "reply":if done_count>0{body.as_str()}else{""},"error":if done_count>0{""}else{body.as_str()}}))
}

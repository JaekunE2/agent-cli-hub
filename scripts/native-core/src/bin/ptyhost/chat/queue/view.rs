use super::*;
pub(super) fn remember(t:&mut Term,row:&V,state:&str){
    scheduled::observe(t,row,state);
    let m=Arc::make_mut(&mut t.meta);
    if m["queuedChatReceipts"].is_null(){m["queuedChatReceipts"]=json!([])}
    if let Some(list)=m["queuedChatReceipts"].as_array_mut(){
        let mut receipt=json!({"id":row["id"],"revision":row["revision"],"at":now(),"state":state,"startedAt":t.started,"sessionId":row["sessionId"]});
        if row["replyId"].is_string(){receipt["replyId"]=row["replyId"].clone()}
        list.insert(0,receipt);
        list.truncate(64);
    }
}
pub(in crate::chat) fn list(t:&Term)->Reply{
    let live=t.exited.is_none()&&t.hibernate.is_none();
    let rows:Vec<_>=items(t).iter().enumerate().map(|(index,row)|{
        let mut v=json!({"id":row["id"],"at":row["at"],"startedAt":t.started,"revision":row["revision"],
            "state":crate::term::queue::state(row,&t.meta,&json!(t.started),live),"afterTurn":row["afterTurn"]==true});
        if current(t,row){
            if row["replyId"].is_string(){v["replyId"]=row["replyId"].clone()}
            v["text"]=row["text"].clone();
            let pending=row["state"]=="queued"&&row["sending"]!=true;
            v["editable"]=json!(live&&pending&&reason::editable(t,row));
            if let Some(why)=reason::blocked(t,row,index){v["blockedBy"]=json!(why)}
            if !pending{
                v["blockedBy"]=json!("전송 기록을 확인한 뒤 다시 시도하세요.")
            }
        }else{
            v["otherSession"]=json!(true);

        }
        v
    }).collect();
    let receipts:Vec<_>=t.meta["queuedChatReceipts"].as_array().into_iter().flatten()
        .filter(|r|r["startedAt"]==t.started&&r["sessionId"]==t.meta["sessionId"])
        .take(64).map(|r|{
            let mut row=json!({"id":r["id"],"revision":r["revision"],"state":r["state"],"at":r["at"]});
            if r["replyId"].is_string(){row["replyId"]=r["replyId"].clone()}
            row
        }).collect();
    (200,json!({"ok":true,"items":rows,"live":live,"receipts":receipts}))
}
pub(in crate::chat) fn probe(t:&Term,key:&V)->Reply{
    let Some(id)=key.as_str()else{return changed()};
    if let Some(row)=items(t).iter().find(|row|row["id"]==id&&current(t,row)){
        return (200,json!({"ok":true,"queued":true,"queueId":id,"queueState":row["state"]}))
    }
    if let Some(r)=t.meta["queuedChatReceipts"].as_array().into_iter().flatten()
        .find(|r|r["id"]==id&&r["startedAt"]==t.started&&r["sessionId"]==t.meta["sessionId"]){
        match r["state"].as_str(){
            Some("confirmed"|"acknowledged")=>return (200,json!({"ok":true})),
            Some("skipped")=>return (200,json!({"ok":true,"queueState":"skipped","queueId":id})),
            _=>return changed()
        }
    }
    let old=&t.meta["queuedChatReceipt"];
    if old["id"]==id&&old["sessionId"]==t.meta["sessionId"]&&old["startedAt"]==t.started&&
        matches!(old["state"].as_str(),Some("skipped"|"confirmed"|"acknowledged")){
        return (200,json!({"ok":true,"queueId":id,"queueState":old["state"]}))
    }
    t.chat_receipts.iter().find(|(k,_)|k==id).map(|(_,r)|(200,r.clone())).unwrap_or_else(changed)
}

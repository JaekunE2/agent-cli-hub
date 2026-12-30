use super::*;
pub(in crate::projects::plan::collab) fn trigger(c:&mut Room,event:&V)->Result<Vec<V>>{
    let mut out=vec![];
    for r in list(&mut c.b["subscriptions"])?{
        if r["status"]!="active"||r["eventType"]!=event["eventType"]||
            !text(&r["targetTaskId"]).is_empty()&&r["targetTaskId"]!=event["taskId"]||
            !text(&r["targetQuestionId"]).is_empty()&&r["targetQuestionId"]!=event["questionId"]||
            !r["targetRevision"].is_null()&&r["targetRevision"]!=event["targetRevision"]{continue}
        r["status"]=json!("triggered");
        r["triggeredAt"]=json!(c.at);
        r["resumePayload"]=event["payload"].clone();
        out.push(r.clone())
    }
    Ok(out)
}

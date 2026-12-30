use super::*;
mod question;
mod reply;
mod limits;
pub(super) use question::ask;
pub(super) use reply::respond;
fn refs(v:&V)->Vec<V>{
    rows(v).iter().take(16).filter_map(|item|{
        let mut r=json!({"path":clip(&item["path"],240),"symbol":clip(&item["symbol"],120),"note":clip(&item["note"],300)});
        if let Some(n)=item["line"].as_u64(){r["line"]=json!(n.max(1))}
        (r["path"]!=""||r["symbol"]!=""||r["note"]!="").then_some(r)
    }).collect()
}
fn base(c:&Room,from:&V,to:&V)->Result<V>{
    Ok(json!({"id":uid()?,"projectId":c.p["id"],"origin":"agent-collab",
        "isUserApproval":false,"toolPermissionsPreserved":true,"externalBroadcast":false,
        "from":members::card(from),"to":members::card(to),"createdAt":c.at,"updatedAt":c.at,
        "delivery":{"mode":"inbox","manualAckRequired":false,"autoTypedToTerminal":false,
            "deliveredAt":c.at,"ackedAt":0}}))
}
pub(super) fn inbox(c:&Room,q:&V)->Result<V>{
    let results=rows(&c.b["messages"]).iter().filter(|v|{
        ["sessionId","termId"].iter().all(|k|text(&q[*k]).is_empty()||q[*k]==v["to"][*k])&&
        (text(&q["status"]).is_empty()||v["status"]==q["status"])&&
        (text(&q["taskId"]).is_empty()||q["taskId"]==v["to"]["taskId"]||q["taskId"]==v["targetTaskId"])
    }).collect::<Vec<_>>();
    Ok(json!({"items":results}))
}
fn delivery(m:&mut V,manual:bool,hold:&str)->Result<()>{
    m["status"]=json!(if !hold.is_empty(){"held"}else if manual{"manual_ack"}else{"delivered"});
    if manual{
        m["delivery"]["manualAckRequired"]=json!(true);
        m["delivery"]["mode"]=json!("manual")
    }
    if !hold.is_empty(){
        m["delivery"]["deliveredAt"]=json!(0);
        m["holdReason"]=json!(hold);
        m["holdMessage"]=json!(match hold{
            "max_rounds"=>"설정한 왕복 횟수에 도달했습니다.",
            "usage_limit"=>"대화 길이 한도에 도달했습니다.",
            _=>"같은 질문이 반복되어 보류했습니다."
        })
    }
    Ok(())
}
fn trigger(c:&mut Room,q:V,r:V)->Result<V>{
    let triggered=events::trigger(c,&json!({"eventType":"question_answered","taskId":q["taskId"],
        "questionId":q["id"],"targetRevision":c.p["revision"],"payload":{"questionId":q["id"],
        "replyId":r["id"],"resolution":q["status"],"body":r["body"],"codeRefs":r["codeRefs"]}}))?;
    Ok(json!({"question":q,"reply":r,"triggeredSubscriptions":triggered}))
}

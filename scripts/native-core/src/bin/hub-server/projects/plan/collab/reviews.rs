use super::*;
pub(super) fn update(c:&mut Room,b:&V)->Result<V>{
    let task=text(&b["taskId"]);
    if !task.is_empty(){c.task(task)?;}
    let key=text(&b["id"]);
    let id=if key.is_empty(){uid()?}else{key.to_owned()};
    let title=clip(&b["title"],160);
    let list_ref=&mut c.b["jointReviews"];
    if !key.is_empty()&&!valid(key){return Err(invalid())}
    if key.is_empty()||!rows(list_ref).iter().any(|r|r["id"]==id){
        list(list_ref)?.push(json!({"id":id,"projectId":c.p["id"],"taskId":task,"title":"공동 검토","status":"open",
            "evidence":[],"agreements":[],"openIssues":[],"finalDecider":null,"createdAt":c.at}))
    }
    let record=find(list_ref,&id)?;
    if !title.is_empty(){record["title"]=json!(title)}
    for (op,field) in [("addEvidence","evidence"),("addAgreement","agreements"),("addIssue","openIssues")]{
        if let Some(v)=b.get(op){
            let summary=clip(&v["summary"],600);
            if summary.is_empty(){return Err(invalid())}
            let mut r=json!({"id":uid()?,"summary":summary,"at":c.at});
            match op{
                "addEvidence"=>for (k,n) in [("fromSessionId",120),("fromAgent",40),("ref",240)]{r[k]=json!(clip(&v[k],n))},
                "addAgreement"=>r["participants"]=json!(rows(&v["participants"]).iter().take(12).map(|s|clip(s,120)).collect::<Vec<_>>()),
                _=>r["status"]=json!("open")
            }
            list(&mut record[field])?.push(r);
        }
    }
    if let Some(id)=b["resolveIssueId"].as_str(){
        let r=find(&mut record["openIssues"],id)?;
        r["status"]=json!("resolved");
        r["resolution"]=json!(clip(&b["issueResolution"],400));
        r["resolvedAt"]=json!(c.at);
    }
    if b["finalDecider"].is_object(){
        if c.remote{return Err(forbidden())}
        let mut fd=json!({"decidedAt":c.at});
        for (k,n) in [("sessionId",120),("agent",40),("role",40),("name",80),("decision",600)]{
            fd[k]=json!(clip(&b["finalDecider"][k],n))
        }
        record["finalDecider"]=fd;
        record["status"]=json!("decided");
    }else if matches!(text(&b["status"]),"open"|"agreed"|"escalated"|"decided"){
        record["status"]=b["status"].clone()
    }
    record["updatedAt"]=json!(c.at);
    Ok(json!({"review":record}))
}

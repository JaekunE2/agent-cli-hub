use super::*;
pub(super) fn request(a:&Args,sub:&str)->Result<(String,V)>{
    let task=a.get("task");
    let session=a.get("session");
    let mut body=json!({});
    let path=match sub{
        "join"=>{
            body=json!({"sessionId":a.need("session")?,"termId":a.get("term"),"agent":a.or("agent","codex"),
                "role":a.or("role","worker"),"taskId":task,"capabilities":{"inbox":true,"autoDeliver":!a.has("manual-ack")}});
            if a.has("file"){body["writePaths"]=json!(a.get("file").split(',').map(str::trim).filter(|s|!s.is_empty()).collect::<Vec<_>>())}
            "members"
        }
        "next"=>{body["sessionId"]=json!(a.need("session")?);"claim-next"}
        "claim"|"release"=>{
            let id=part(if a.pos(2).is_empty(){task}else{a.pos(2)})?;
            body=if sub=="claim"{json!({"sessionId":a.need("session")?,"agent":a.get("agent"),"role":a.get("role")})}
                else{json!({"sessionId":session,"force":a.has("force")})};
            return Ok((format!("tasks/{id}/{sub}"),body))
        }
        "event"|"subscribe"=>{
            body["eventType"]=json!(a.need("event")?);
            numbers(a,&mut body,&[("rev","targetRevision")])?;
            if sub=="subscribe"{
                body["sessionId"]=json!(a.need("session")?);
                body["targetTaskId"]=json!(task);body["targetQuestionId"]=json!(a.get("question"));
                "subscriptions"
            }else{
                body["taskId"]=json!(task);body["questionId"]=json!(a.get("question"));
                numbers(a,&mut body,&[("current-rev","currentRevision")])?;
                "events"
            }
        }
        "review"=>{
            body=json!({"id":a.get("id"),"title":a.get("title"),"taskId":task});
            if a.has("evidence"){body["addEvidence"]=json!({"fromSessionId":a.get("from"),"fromAgent":a.get("agent"),"summary":a.get("evidence"),"ref":a.get("ref")})}
            if a.has("agreement"){body["addAgreement"]=json!({"summary":a.get("agreement")})}
            if a.has("issue"){body["addIssue"]=json!({"summary":a.get("issue"),"raisedBy":a.get("from")})}
            if a.has("decider"){body["finalDecider"]=json!({"sessionId":a.get("decider"),"decision":a.get("decision")})}
            "reviews"
        }
        _=>return messages::request(a,sub)
    };
    Ok((path.into(),body))
}

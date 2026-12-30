use super::*;
pub(super) fn add(h:&Hub,b:&V)->Result<V>{
    let id=text(&b["id"]);
    let body=crate::redaction::clean(&clean(text(&b["text"]),8000),&h.auth.token);
    let status=text(&b["status"]);
    if !matches!(status,"doing"|"done"|"blocked")||body.is_empty()&&status=="doing"{return Err(INVALID)}
    let by=text(&b["by"]);
    if !tasks::term(by){return Err(DENY)}
    let t=live(h)?.into_iter().find(|t|label(t)==by).ok_or(ABSENT)?;
    let row=edit(h,|d|{
        let r=find(d,id)?;
        let g=grant::check(&mode()?,&db()?,&t)?;
        // The CLI may allocate its durable session ID after launch. Pin it once,
        // under the same transaction that verifies the launch, grant and process.
        if text(&r["sessionId"]).is_empty()&&text(&g["sessionId"]).is_empty(){
            r["sessionId"]=t["sessionId"].clone();
        }
        if !authorized(r,&t,&g){return Err(DENY)}
        let mut reports=rows(&r["reports"]).to_vec();
        reports.push(json!({"status":status,"text":clean(&body,2000),"by":by,"at":iso()}));
        reports.drain(..reports.len().saturating_sub(50));
        r["reports"]=reports.into();
        if status!="doing"{r["status"]=status.into();r["endedAt"]=iso().into()}
        Ok(r.clone())
    })?;
    tasks::change(h,"report",&json!({"id":row["task"],"text":body,"status":status}))?;
    if status!="doing"{notice::queue(h,&row)}
    let row=public(row);
    Ok(json!({"ok":true,"handoff":row,"task":row["task"]}))
}
fn authorized(r:&V,t:&V,g:&V)->bool{
    r["status"]=="running"&&r["term"]==label(t)&&r["pid"]==t["pid"]&&r["startedAt"]==t["startedAt"]&&
        r["sessionId"]==t["sessionId"]&&
        g["by"]=="pickle"&&g["jobId"].is_string()&&g["jobId"]==r["jobId"]&&
        g["req"].is_string()&&g["req"]==r["request"]&&g["task"]==r["task"]
}
#[cfg(test)]#[test]
fn only_the_assigned_session_can_report(){
    let r=json!({"status":"running","term":"t:9","pid":7,"startedAt":4,"request":"S1","jobId":"x","task":"P2","sessionId":"one"});
    let t=json!({"id":9,"pid":7,"startedAt":4,"sessionId":"one"});
    let g=json!({"by":"pickle","sessionId":"one","req":"S1","jobId":"x","task":"P2"});
    assert!(authorized(&r,&t,&g));
    for k in ["pid","startedAt","sessionId","jobId","request","task"]{
        let mut x=r.clone();x[k]=V::Null;
        assert!(!authorized(&x,&t,&g))
    }
}

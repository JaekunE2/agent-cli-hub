use super::*;
pub(super) fn post(c:&mut Room,v:&V)->Result<V>{
    let from=if v["from"].is_object(){view::pick(c.actor(&v["from"])?,"sessionId role agent")}
        else{json!({"sessionId":"user","agent":"user","role":"leader"})};
    let body=clip(&v["body"],2000);
    if body.is_empty(){return Err(invalid())}
    let title=clip(&v["title"],120);
    let severity=match text(&v["severity"]){"warn"=>"warn","urgent"=>"urgent",_=>"info"};
    let row=json!({"id":uid()?,"projectId":c.p["id"],"kind":"notice","severity":severity,
        "origin":if from["sessionId"]=="user"{"user"}else{"agent-collab"},
        "title":if title.is_empty(){"팀 공지"}else{&title},"body":body,"from":from,
        "createdAt":c.at,"updatedAt":c.at,"requiresReply":v["requiresReply"]==true,"readBy":[]});
    list(&mut c.b["notices"])?.push(row.clone());
    Ok(json!({"notice":row}))
}
pub(super) fn read(c:&mut Room,id:&str,v:&V)->Result<V>{
    let sid=c.actor(v)?["sessionId"].clone();
    let row=find(&mut c.b["notices"],id)?;
    let seen=list(&mut row["readBy"])?;
    if !seen.contains(&sid){seen.push(sid)}
    Ok(json!({"notice":row}))
}

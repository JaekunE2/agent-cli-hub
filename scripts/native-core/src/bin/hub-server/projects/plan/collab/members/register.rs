use super::*;
impl Room<'_>{
    pub(in crate::projects::plan::collab) fn actor(&self,a:&V)->Result<&V>{
        let sid=text(&a["sessionId"]);
        let tid=text(&a["termId"]);
        let m=self.people.iter().find(|m|if !sid.is_empty(){m["sessionId"]==sid}
            else{!tid.is_empty()&&m["termId"]==tid}).ok_or_else(forbidden)?;
        if !text(&a["taskId"]).is_empty()&&m["taskId"]!=a["taskId"]{return Err(forbidden())}
        if !tid.is_empty()&&m["termId"]!=tid||
            self.terms.iter().any(|t|t["id"]==m["termId"]&&t["exited"].is_null()&&
                (t["sessionId"]!=m["sessionId"]||t["projectTask"]["projectId"]!=self.p["id"])){
            return Err(error(StatusCode::CONFLICT,"SESSION_REPLACED","수신 세션이 바뀌었습니다. 대상을 다시 확인하세요."))
        }
        Ok(m)
    }
}
pub(in crate::projects::plan::collab) fn register(c:&mut Room,b:&V)->Result<V>{
    let mut m=c.actor(&json!({"sessionId":b["sessionId"],"termId":b["termId"]}))?.clone();
    let id=text(&b["taskId"]);
    if !id.is_empty(){
        let task=c.task(id)?;
        if m["taskId"]!=""&&m["taskId"]!=id{return Err(forbidden())}
        m["taskId"]=json!(id);
        m["writePaths"]=json!(rows(&task["writePaths"]));
    }
    if !text(&b["role"]).is_empty(){m["role"]=json!(clip(&b["role"],40))}
    m["capabilities"]=json!({"inbox":b["capabilities"]["inbox"]!=false,"autoDeliver":b["capabilities"]["autoDeliver"]!=false});
    if m["registeredAt"].is_null(){m["registeredAt"]=json!(c.at)}
    m["updatedAt"]=json!(c.at);
    let v=list(&mut c.b["members"])?;
    v.retain(|r|r["sessionId"]!=m["sessionId"]);
    v.push(m.clone());
    Ok(json!({"member":m}))
}
pub(in crate::projects::plan::collab) fn search(c:&Room,q:&V)->Result<V>{
    let file=text(q.get("file").unwrap_or(&q["path"])).replace('\\',"/").to_lowercase();
    let items=c.people.iter().filter(|v|{
        ["role","agent","taskId"].iter().all(|k|text(&q[*k]).is_empty()||text(&v[*k]).eq_ignore_ascii_case(text(&q[*k])))&&
        (file.is_empty()||rows(&v["writePaths"]).iter().any(|x|{
            let p=text(x).replace('\\',"/").to_lowercase();
            format!("{p}/").starts_with(&format!("{file}/"))||format!("{file}/").starts_with(&format!("{p}/"))
        }))
    }).collect::<Vec<_>>();
    Ok(json!({"items":items}))
}

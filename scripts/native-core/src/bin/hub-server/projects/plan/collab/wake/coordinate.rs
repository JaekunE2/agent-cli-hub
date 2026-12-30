use super::*;
mod planned;
#[cfg(test)] mod tests;
fn flag(c:&mut Room,id:&V,task:&V,reason:&str)->Result<bool>{
    let key=format!("team-{}",text(id));
    if rows(&c.b["jointReviews"]).iter().any(|r|r["id"]==key){return Ok(false)}
    let v=json!({"id":key,"taskId":c.task(text(task)).ok().map(|t|text(&t["id"])),
        "title":"리더 확인 요청","status":"escalated","addIssue":{"summary":reason}});
    reviews::update(c,&v)?;
    Ok(true)
}
pub(in crate::projects::plan::collab) fn update(c:&mut Room)->Result<(bool,bool)>{
    let Some(since)=c.b["team"]["since"].as_u64()else{return Ok((false,false))};
    if ["pausedAt","archivedAt"].iter().any(|k|c.p[*k].as_u64().unwrap_or(0)>0){return Ok((false,false))}
    let mut changed=false;
    let mut wait=false;
    let active=rows_for(c);
    let mut issues=vec![];
    for m in rows(&c.b["messages"]){
        let Some(at)=m["createdAt"].as_u64().filter(|n|*n>=since&&*n<=c.at)else{continue};
        if m["kind"]!="question"{continue}
        let why=match text(&m["status"]){
            "expired"=>"응답 기한 초과","rejected"=>"요청 거절","held"=>"반복 또는 한도 초과",
            "delivered"|"in_progress" if !active.iter().any(|t|t["sessionId"]==m["to"]["sessionId"]&&
                (text(&m["to"]["taskId"]).is_empty()||t["taskId"]==m["to"]["taskId"]))=>{
                    if c.at-at<90000{wait=true;continue}
                    "수신 세션 연결 대기"
                }
            _=>continue
        };
        issues.push((m["id"].clone(),m["taskId"].clone(),format!("{why} · 질문 {}",text(&m["id"]))));
    }
    for t in rows(&c.p["tasks"]){
        if t["reviewPaused"]==true&&matches!(text(&t["reviewStatus"]),"error"|"merge-blocked"|"rejected"){
            let k=format!("{}-{}",text(&t["id"]),text(&t["reviewStatus"]));
            issues.push((json!(k),t["id"].clone(),format!("검토 또는 통합 중단 · {}",clip(&t["title"],120))));
        }
    }
    for (id,task,reason) in issues{changed|=flag(c,&id,&task,&reason)?}
    if c.p["autopilot"]==true{planned::check(c,&active,since,&mut changed,&mut wait)?}
    Ok((changed,wait))
}

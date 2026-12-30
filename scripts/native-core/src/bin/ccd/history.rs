use super::*;
mod query;
fn match_id(rows:&[V],key:&str)->Result<Option<String>>{
    let mut ids=std::collections::BTreeSet::new();
    let prefix=key.to_lowercase();
    for id in rows.iter().map(|v|text(&v["sessionId"])){
        if id.eq_ignore_ascii_case(key){return Ok(Some(id.into()))}
        if id.to_lowercase().starts_with(&prefix){ids.insert(id);}
    }
    if ids.len()>1{return Err("일치하는 대화가 여러 개입니다. 전체 ID를 지정하세요.".into())}
    Ok(ids.first().map(|s|s.to_string()))
}
pub(super) async fn id(c:&Client,key:&str)->Result<String>{
    if key.trim().is_empty(){return Err("세션 ID를 지정하세요.".into())}
    if key.len()>=36&&!key.starts_with("t:"){return Ok(key.into())}
    let o=c.get("/api/overview").await?;
    if key.starts_with("t:"){return terminal::session(&o,key).ok_or("대화를 확인하지 못했습니다.".into())}
    let mut rows=list(&o["terms"]).to_vec();
    rows.extend_from_slice(list(&o["live"]));
    if let Some(id)=match_id(&rows,key)?{return Ok(id)}
    let recent=c.get("/api/recent?n=300&auto=1").await?;
    Ok(match_id(list(&recent["sessions"]),key)?.unwrap_or_else(||key.into()))
}
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    if a.pos(0)=="search"{return query::search(c,a).await}
    let n=a.limit(30)?;
    let id=id(c,a.pos(1)).await?;
    let mut path=format!("/api/transcript?id={}",encode(&id));
    let at=if a.has("at"){let v=a.number("at")?;path+=&format!("&at={v}"); Some(v)}else{None};
    let v=c.get(&path).await?;
    let m=list(&v["messages"]);
    let base=v["base"].as_u64().unwrap_or(0);
    if m.is_empty(){return Err("대화 내용이 없습니다.".into())}
    let start=match at{
        Some(i)if i>=base&&i-base<m.len() as u64=>((i-base)as usize).saturating_sub(n/2),
        Some(_)=>return Err("지정한 대화 위치를 찾지 못했습니다.".into()),
        None=>m.len().saturating_sub(n)
    };
    query::show(&v,&id,m,start,n,base,a)
}


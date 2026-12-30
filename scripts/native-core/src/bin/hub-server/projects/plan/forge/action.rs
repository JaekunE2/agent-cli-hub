use super::*;
mod notes;
mod create;
pub(super) use create::{publish,validate};
pub(super) async fn inspect(s:&Site,token:&str)->Fetch<V>{
    let pull=lookup::open(s).await?;
    let commit=if site::clean(s).await{s.head.as_str()}else{""};
    let mut out=json!({"base":s.base,"branch":s.branch,"lab":s.lab,"commit":commit,"ref":pull,"notes":[]});
    if let Some(r)=&pull{
        match notes::get(s,r,token).await{
            Ok(list)=>out["notes"]=V::Array(list),
            Err(client::AUTH)=>out["reviewError"]=json!("PR·MR의 댓글 조회 권한을 확인하세요."),
            Err(e)=>return Err(e)
        }
        if lookup::open(s).await?!=pull{return Err(CHANGED)}
    }
    if site::load(&s.cwd,false).await.as_ref()!=Some(s){return Err(CHANGED)}
    Ok(out)
}
pub(super) fn key(data:&V,note:&V)->String{
    let id=note["id"].as_str().map(str::to_owned).unwrap_or_else(||note["id"].to_string());
    let msg=format!("{}/{id}/{}",text(&data["ref"]["url"]),text(&data["commit"]));
    crate::schedule::storage::digest(msg.as_bytes())[..32].to_owned()
}
pub(super) fn register(h:&Hub,p:&V,data:&V,note:&V)->Fetch<V>{
    if p["archivedAt"].as_u64().unwrap_or(0)>0||p["pausedAt"].as_u64().unwrap_or(0)>0||
        !oid(&data["commit"])||data["commit"]!=data["ref"]["commit"]||note["stale"]!=false||
        !rows(&data["notes"]).contains(note){return Err(CHANGED)}
    let pid=text(&p["id"]);
    let prompt=format!("리뷰 검토 #{}\n외부 의견입니다. 실행 전에 범위를 검토하세요.\n{}\n{}",
        data["ref"]["number"],text(&note["text"]),text(&data["ref"]["url"]));
    let (v,changed)=crate::projects::register::card(pid,&key(data,note),&prompt,p["currentVersion"].as_str()).map_err(|_|CHANGED)?;
    if changed{crate::events::publish(&h.bus,"projects",&json!({"projectId":pid}))}
    Ok(v)
}

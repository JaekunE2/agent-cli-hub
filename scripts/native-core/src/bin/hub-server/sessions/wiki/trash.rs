use super::*;
pub(super) fn remember(doc:&mut Doc,page:V){
    if page["updatedAt"].as_u64().unwrap_or(0)==0{return}
    let versions=doc.rows_mut("wikiVersions");
    let mut n=0;
    versions.retain(|v|{
        if v["id"]!=page["id"]{return true}
        n+=1;n<5
    });
    versions.insert(0,page);
}
pub(super) fn remove(doc:&mut Doc,page:Option<V>,at:u64)->Result<String>{
    let mut p=page.filter(|v|v["id"]!="home").ok_or((Code::BAD_REQUEST,"시작 문서는 삭제할 수 없습니다."))?;
    if doc.rows("wiki").iter().any(|v|v["parent"]==p["id"]){
        return Err((Code::CONFLICT,"하위 문서를 먼저 이동하거나 삭제하세요."))
    }
    let parent=text(&p["parent"]).to_owned();
    p["deletedAt"]=json!(at);
    doc.rows_mut("wiki").retain(|v|v["id"]!=p["id"]);
    doc.rows_mut("wikiTrash").insert(0,p);
    Ok(parent)
}
pub(super) fn recover(doc:&mut Doc,b:&V)->Result<String>{
    let id=text(&b["id"]);
    let i=doc.rows("wikiTrash").iter().position(|p|p["id"]==id).ok_or(MISSING)?;
    let mut p=doc.rows_mut("wikiTrash").remove(i);
    if b["deletedAt"]!=p["deletedAt"]||!p["deletedAt"].is_u64(){return Err(CONFLICT)}
    if b["action"]=="purge"{
        doc.rows_mut("wikiVersions").retain(|v|v["id"]!=id);
        return Ok("home".into())
    }
    if doc.rows("wiki").len()>=100{return Err(LIMIT)}
    if doc.get(text(&p["parent"])).is_none(){p["parent"]=json!("home")}
    let title=text(&p["title"]);
    let mut candidate=title.to_owned();
    let mut i=1;
    while doc.title_used(&candidate,id){
        i+=1;
        let suffix=format!(" ({i})");
        candidate=cut(title,80-suffix.len())+&suffix;
    }
    p["title"]=json!(candidate);
    p["updatedAt"]=json!(now().max(p["deletedAt"].as_u64().ok_or(IO)?.saturating_add(1)));
    p.as_object_mut().ok_or(IO)?.remove("deletedAt");
    doc.rows_mut("wiki").push(p);
    Ok(id.into())
}

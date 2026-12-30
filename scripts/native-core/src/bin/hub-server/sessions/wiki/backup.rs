use super::*;
const SCHEMA:&str="project-wiki-v1";
pub(super) fn export(doc:&Doc)->Result<V>{
    let mut out=json!({"id":doc.v["id"],"note":doc.v["note"],"noteFormat":doc.v["noteFormat"],
        "noteAt":doc.v["noteAt"],"schema":SCHEMA});
    for k in LISTS{
        out[k]=V::Array(doc.rows(k).iter().map(|p|doc.full(p)).collect::<Result<Vec<_>>>()?);
    }
    Ok(out)
}
fn date(v:&V)->Result<u64>{v.as_u64().filter(|n|*n<=9007199254740991).ok_or(INVALID)}
fn fmt(v:Option<&V>)->Result<&str>{v.map(format).unwrap_or(Ok("markdown"))}
pub(super) fn restore(doc:&mut Doc,b:&V)->Result<String>{
    if !text(&doc.v["note"]).is_empty()||LISTS.iter().any(|k|!doc.rows(k).is_empty()){
        return Err((Code::CONFLICT,"기존 문서나 이력이 있어 복원을 보류했습니다."))
    }
    if b["schema"]!=SCHEMA||b["id"]!=doc.v["id"]{return Err(INVALID)}
    if list(&b["wiki"]).len()>100{return Err(LIMIT)}
    doc.v["note"]=json!(body(&b["note"])?);
    doc.v["noteFormat"]=json!(fmt(b.get("noteFormat"))?);
    doc.v["noteAt"]=json!(b.get("noteAt").map(date).transpose()?.unwrap_or(0));
    let mut ids=HashMap::from([("home",0)]);
    for k in LISTS{
        for p in b[k].as_array().ok_or(INVALID)?{
            let id=text(&p["id"]);
            if !ident(id)||id.len()>80||id!="home"&&!p["parent"].is_string(){return Err(INVALID)}
            let title=edit::title(&p["title"])?;
            if k=="wiki"&&doc.title_used(title,id){return Err(INVALID)}
            if k=="wikiVersions"{
                let n=ids.get_mut(id).ok_or(INVALID)?;
                *n+=1;
                if *n>5{return Err(INVALID)}
            }else if ids.insert(id,0).is_some(){return Err(INVALID)}
            let mut row=json!({"id":id,"title":title,"format":fmt(p.get("format"))?,
                "updatedAt":date(&p["updatedAt"])?,"body":body(&p["body"])?});
            if id!="home"{row["parent"]=p["parent"].clone()}
            if k=="wikiTrash"{row["deletedAt"]=json!(date(&p["deletedAt"])?)}
            doc.rows_mut(k).push(row)
        }
    }
    for p in doc.rows("wiki"){edit::parent(doc,text(&p["id"]),text(&p["parent"]))?}
    Ok("home".into())
}

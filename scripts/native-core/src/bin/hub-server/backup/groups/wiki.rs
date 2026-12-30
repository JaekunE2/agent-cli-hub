use super::*;
pub(super) fn attach(group:&mut V,data:&V)->Result<()>{
    if !["note","wiki","wikiVersions","wikiTrash"].iter().any(|k|!data[*k].is_null()){return Ok(())}
    let id=text(&group["id"]);
    let mut doc=json!({"id":id,"note":data.get("note").cloned().unwrap_or_else(||json!("")),
        "noteAt":group["noteAt"].as_u64().unwrap_or_default()});
    if let Some(format)=data.get("noteFormat").filter(|f|!f.is_null()){doc["noteFormat"]=format.clone()}
    for k in ["wiki","wikiTrash","wikiVersions"]{
        let mut rows=vec![];
        if let Some(list)=data.get(k).filter(|f|!f.is_null()){
            for original in list.as_array().ok_or(INVALID)?{
                if !original.is_object(){return Err(INVALID)}
                let mut p=original.clone();
                if p.get("parent").is_none(){p["parent"]=json!("home")}
                if p.get("title").is_none(){p["title"]=p["id"].clone()}
                if p.get("updatedAt").is_none(){p["updatedAt"]=0.into()}
                if k=="wikiTrash"&&p.get("deletedAt").is_none(){p["deletedAt"]=p["updatedAt"].clone()}
                rows.push(p)
            }
        }
        doc[k]=V::Array(rows);
    }
    let validated=sessions::portable_wiki(id,doc)?;
    for k in ["note","noteAt","noteFormat","wiki","wikiTrash","wikiVersions"]{group[k]=validated[k].clone()}
    group["hasNote"]=json!(!text(&group["note"]).is_empty()||group["wiki"].as_array().is_some_and(|v|!v.is_empty()));
    Ok(())
}

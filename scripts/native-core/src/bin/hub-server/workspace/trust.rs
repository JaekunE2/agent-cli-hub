use super::*;
fn public(r:&V)->V{
    json!({"id":r["id"],"path":r["binding"]["path"],"includeDescendants":r["includeDescendants"],
        "createdAt":r["createdAt"],"updatedAt":r["updatedAt"]})
}
fn set_binding(rows:&mut Vec<V>,b:&V,id:Option<&str>)->Result<Option<V>>{
    let now=chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
    let add=id.is_none();
    let mut index=rows.len();
    let mut item=if let Some(id)=id{
        let i=rows.iter().position(|v|v["id"]==id).ok_or("FOLDER_NOT_FOUND")?;
        index=i;
        let row=rows.remove(i);
        if b.get("includeDescendants").is_none(){return Ok(None)}
        folder::current(&row["binding"]).ok_or("FOLDER_CHANGED")?;
        row
    }else{
        let dir=inspect(&b["path"])?;
        if rows.iter().any(|v|v["binding"]["key"]==dir["key"]){return Err("FOLDER_EXISTS")}
        json!({"id":crate::schedule_write::new_uuid().map_err(|_|IO)?,"binding":dir,"createdAt":now})
    };
    let recursive=b.get("includeDescendants").unwrap_or(&V::Bool(false)).as_bool().ok_or(INVALID)?;
    if recursive&&Path::new(text(&item["binding"]["path"])).parent().is_none(){return Err(BAD)}
    item["includeDescendants"]=json!(recursive);
    item["updatedAt"]=json!(now);
    let view=add.then(||public(&item));
    rows.insert(index,item);
    Ok(view)
}
pub fn action(m:Method,id:Option<String>,b:V)->Result<V>{
    store::with(m!=Method::GET,|s|{
        if m!=Method::GET{
            if m==Method::POST{store::fields(&b,&["path","revision"],&["includeDescendants"])?}
            else if m==Method::PATCH{store::fields(&b,&["revision","includeDescendants"],&[])?}
            else{store::fields(&b,&["revision"],&[])?}
            let n=store::next(&b,&s["trustRevision"])?;
            let view=set_binding(s["trustedFolders"].as_array_mut().ok_or(IO)?,&b,id.as_deref())?;
            s["trustRevision"]=json!(n);
            if let Some(v)=view{return Ok(json!({"revision":n,"item":v}))}
        }
        Ok(json!({"revision":s["trustRevision"],"items":list(&s["trustedFolders"]).iter().map(public).collect::<Vec<_>>()}))
    })
}

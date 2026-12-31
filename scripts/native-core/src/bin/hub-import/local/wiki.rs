use super::*;
use std::collections::HashMap;

fn body(v:&V)->Result<&str,Error>{
    v.as_str().filter(|s|!s.contains('\0')&&s.encode_utf16().count()<=20000).ok_or(Error::Invalid)
}
fn format(v:&V)->Result<&str,Error>{
    match v.as_str(){
        Some(f@("markdown"|"html"))=>Ok(f),
        _ if v.is_null()=>Ok("markdown"),
        _=>Err(Error::Invalid)
    }
}
pub(super) fn attach(row:&mut V,g:&V,doc:&V)->Result<(),Error>{
    let note=if doc["note"].is_null(){""}else{body(&doc["note"])?};
    row["note"]=json!(note);
    row["noteFormat"]=json!(format(&doc["noteFormat"])?);
    row["noteAt"]=json!(g["noteAt"].as_u64().or(doc["noteAt"].as_u64()).unwrap_or(0));
    let mut ids=HashMap::from([("home",0)]);
    for k in ["wiki","wikiTrash","wikiVersions"]{
        if doc[k].is_null(){continue}
        let mut pages=vec![];
        for p in doc[k].as_array().ok_or(Error::Invalid)?{
            let id=p["id"].as_str().ok_or(Error::Invalid)?;
            if !ident(id)||id.len()>80{return Err(Error::Invalid)}
            if k=="wikiVersions"{
                let n=ids.get_mut(id).ok_or(Error::Invalid)?;
                *n+=1;
                if *n>5{return Err(Error::Invalid)}
            }else if ids.insert(id,0).is_some(){return Err(Error::Invalid)}
            let time=p["updatedAt"].as_u64().unwrap_or(0);
            let mut page=json!({"id":id,"title":p["title"].as_str().unwrap_or(id),
                "body":body(&p["body"])?,"format":format(&p["format"])?,"updatedAt":time});
            if id!="home"{page["parent"]=json!(p["parent"].as_str().unwrap_or("home"))}
            if k=="wikiTrash"{page["deletedAt"]=json!(p["deletedAt"].as_u64().unwrap_or(time))}
            pages.push(page);
        }
        if k=="wiki"&&pages.len()>100{return Err(Error::Invalid)}
        row[k]=V::Array(pages);
    }
    if let Some(pages)=row["wiki"].as_array(){
        let parents:HashMap<_,_>=pages.iter().map(|p|(p["id"].as_str().unwrap(),&p["parent"])).collect();
        for mut parent in parents.values().copied(){
            for _ in 0..pages.len(){
                if parent=="home"{break}
                parent=parents.get(parent.as_str().ok_or(Error::Invalid)?).ok_or(Error::Invalid)?;
            }
            if parent!="home"{return Err(Error::Invalid)}
        }
    }
    row["hasNote"]=json!(!note.is_empty()||row["wiki"].as_array().is_some_and(|p|!p.is_empty()));
    Ok(())
}

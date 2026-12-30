use super::*;
mod prompt;
pub(super) use prompt::render;

pub(super) fn add(db:&mut V,b:&V,cfg:&V)->Result<V>{
    let body=clean(&b["text"],limit(cfg));
    if body.is_empty(){return Err(BAD)}
    let mut title=clean(&b["title"],140);
    if title.is_empty(){title=body.lines().next().ok_or(BAD)?.chars().take(80).collect()}
    let mut src=clean(&b["source"],80);
    if src.is_empty(){src="hub".into()}
    let kind=match text(&b["type"]){s if TYPES.contains(&s)=>s,_=>"other"};
    let seq=rows(&db["items"]).iter().filter_map(|it|text(&it["id"]).strip_prefix('R')?.parse::<u64>().ok())
        .max().unwrap_or(0).max(db["seq"].as_u64().unwrap_or(0)).checked_add(1).ok_or(IO)?;
    let timestamp=now();
    let row=json!({"id":format!("R{seq}"),"title":title,"type":kind,"source":src,"status":"open",
        "createdAt":timestamp,"updatedAt":timestamp,"text":body,"notes":[]});
    db["seq"]=json!(seq);
    db["items"].as_array_mut().ok_or(IO)?.push(row.clone());
    Ok(row)
}

pub(super) fn update(row:&mut V,b:&V)->Result<V>{
    let status=text(&b["status"]);
    let note=clean(&b["note"],4000);
    if status.is_empty()&&note.is_empty()||!status.is_empty()&&!STATES.contains(&status){return Err(BAD)}
    let mut by=clean(&b["by"],80);
    if by.is_empty(){by="hub".into()}
    let at=now();
    let mut v=json!({"at":at,"by":by});
    if !status.is_empty(){
        row["status"]=json!(status);
        v["status"]=json!(status);
        if status=="doing"{row["owner"]=json!(by)}
    }
    let title=clean(&b["title"],140);
    if !title.is_empty(){row["title"]=json!(title)}
    if !note.is_empty(){v["text"]=json!(note)}
    if row["notes"].is_null(){row["notes"]=json!([])}
    let notes=row["notes"].as_array_mut().ok_or(IO)?;
    notes.push(v);
    if notes.len()>60{notes.drain(..notes.len()-60);}
    row["updatedAt"]=json!(at);
    Ok(row.clone())
}

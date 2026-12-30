use super::*;
pub(super) fn new(book:&Book,b:&V,terms:&[V])->Result<V,Fail>{
    let comment=text(&b["comment"]);
    let message=b["message"].as_str().ok_or_else(bad)?;
    if comment.trim().is_empty()||comment.encode_utf16().count()>4000||message.encode_utf16().count()>8000{return Err(bad())}
    let parent=text(&b["parentId"]);
    if !parent.is_empty()&&!matches!(text(&book.row(parent)?["state"]),"ready"|"done"){return Err(bad())}
    let term=text(&b["targetTerm"]);
    let mut sid=text(&b["targetSid"]);
    if sid.len()>128||term.len()>32{return Err(bad())}
    let mut started=V::Null;
    if !term.is_empty(){
        let t=terms.iter().find(|t|t["id"]==term&&t["exited"].is_null()&&t["restoring"]!=true).ok_or_else(changed)?;
        if !sid.is_empty()&&t["sessionId"]!=sid{return Err(changed())}
        sid=text(&t["sessionId"]);
        started=t["startedAt"].clone()
    }
    if !b["expectedStartedAt"].is_null()&&b["expectedStartedAt"]!=started{return Err(changed())}
    let (bytes,info)=review::current(book)?;
    let id=crate::schedule_write::new_uuid().map_err(|_|error())?;
    let row=json!({"id":id,"scope":book.key,"path":book.file,"kind":info["kind"],
        "ext":format!(".{}",text(&info["ext"])),"state":"draft","comment":comment.trim(),
        "message":message,"parentId":parent,"targetTerm":term,"targetSid":sid,"targetStartedAt":started,
        "targetLabel":text(&b["targetLabel"]).chars().take(150).collect::<String>(),
        "createdAt":crate::usage::millis()});
    book.create(&id)?;
    files::create(&book.file_for(&row,"before")?,&bytes).map_err(|_|error())?;
    book.save(&row)?;
    Ok(row)
}

use super::*;
pub(super) fn update(book:&Book,row:&mut V)->Result<(),Fail>{
    let (bytes,_)=review::current(book)?;
    let before=files::read(&book.file_for(row,"before")?,LIMIT).map_err(|_|error())?.ok_or_else(missing)?;
    if before==bytes{return Err(fail(Code::CONFLICT,"아직 산출물 내용이 바뀌지 않았습니다."))}
    files::atomic(&book.file_for(row,"after")?,&bytes).map_err(|_|error())?;
    row["state"]=json!("ready");
    Ok(())
}
pub(super) fn finished(row:&V,terms:&[V])->bool{
    let mut sid=text(&row["targetSid"]);
    if sid.is_empty(){
        let Some(term)=terms.iter().find(|t|t["id"]==row["targetTerm"]&&
            t["startedAt"].is_number()&&t["startedAt"]==row["targetStartedAt"])else{return false};
        sid=text(&term["sessionId"])
    }
    let Some(data)=linked::messages(sid,"40")else{return false};
    let events=rows(&data["messages"]);
    let Some(last)=events.iter().rposition(|v|v["role"]=="user")else{return false};
    let marker=format!("Review-ID: {}",text(&row["id"]));
    text(&events[last]["text"]).contains(&marker)&&events[last+1..].iter().any(|v|{
        let s=text(&v["text"]).trim();
        v["role"]=="assistant"&&!s.is_empty()&&!s.starts_with('⚙')&&v["phase"]!="commentary"&&v["streaming"]!=true
    })
}

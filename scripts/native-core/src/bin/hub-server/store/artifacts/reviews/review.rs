use super::*;
pub(super) fn write(book:&Book,id:&str,b:&V,terms:&[V])->Result<Response,Fail>{
    let op=text(&b["operation"]);
    if op=="create"&&id.is_empty(){
        let row=create::new(book,b,terms)?;
        return Ok(response(json!({"review":book.public(row)}),Code::CREATED))
    }
    let mut row=book.row(id)?;
    let state=text(&row["state"]);
    match op{
        "complete" if state=="ready"=>row["state"]=json!("done"),
        "capture" if matches!(state,"pending"|"uncertain")=>capture::update(book,&mut row)?,
        "discard"|"sent"|"uncertain"=>{
            let next=match op{"discard"=>"discarded","sent"=>"pending",_=>"uncertain"};
            if state=="draft"{row["state"]=json!(next)}
            else if state!=next&&!(op=="sent"&&matches!(state,"ready"|"done")){return Err(changed())}
        }
        "capture"|"complete"=>return Err(changed()),
        _=>return Err(bad())
    }
    book.save(&row)?;
    if op=="discard"{
        let p=book.file_for(&row,"before")?;
        if crate::history::files::plain(&p).is_some_and(|m|m.is_file()){let _=fs::remove_file(p);}
    }
    Ok(response(json!({"review":book.public(row)}),Code::OK))
}
pub(super) fn current(book:&Book)->Result<(Vec<u8>,V),Fail>{
    let data=read::entries(&book.key,false)?;
    let info=rows(&data["items"]).iter().find(|v|v["path"]==book.file&&matches!(text(&v["kind"]),"image"|"html")).ok_or_else(missing)?;
    if info["size"].as_u64().is_none_or(|n|n>LIMIT as u64){
        return Err(fail(Code::PAYLOAD_TOO_LARGE,"검토용 사본은 최대 8MB입니다."))
    }
    let path=metadata::listed(&book.key,&book.file)?;
    let stamp=||fs::metadata(&path).and_then(|m|m.modified()).map_err(|_|changed());
    let old=stamp()?;
    let bytes=files::read(&path,LIMIT).map_err(|_|changed())?.ok_or_else(missing)?;
    if old!=stamp()?||info["size"]!=bytes.len(){return Err(changed())}
    Ok((bytes,info.clone()))
}

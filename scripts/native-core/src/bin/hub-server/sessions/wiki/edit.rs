use super::*;
pub(super) fn title(v:&V)->Result<&str>{
    let s=text(v).trim();
    if s.is_empty()||s.encode_utf16().count()>80||s.contains(['[',']'])||s.chars().any(|c|c<' '){
        return Err((Code::BAD_REQUEST,"제목은 대괄호 없이 80자 이내로 입력하세요."))
    }
    Ok(s)
}
pub(super) fn parent<'a>(doc:&'a Doc,id:&str,mut key:&'a str)->Result<()>{
    for _ in 0..=doc.rows("wiki").len(){
        if key=="home"{return Ok(())}
        if key==id{break}
        let Some(p)=doc.get(key)else{break};
        key=text(&p["parent"]);
    }
    Err((Code::BAD_REQUEST,"상위 문서를 다시 선택하세요."))
}
pub(super) fn note(doc:&mut Doc,b:&V)->Result<String>{
    change(doc,&json!({"action":"save","id":"home","updatedAt":b["noteAt"],
        "body":b["note"],"format":"markdown"}))
}
pub(super) fn change(doc:&mut Doc,b:&V)->Result<String>{
    if b.get("id").is_some_and(|v|!v.is_null()&&!v.is_string()){return Err(INVALID)}
    let id=text(&b["id"]);
    match text(&b["action"]){
        "restore"|"purge"=>return trash::recover(doc,b),
        "delete"|"save"=>{},
        _=>return Err(INVALID)
    }
    let page=if id=="home"{Some(doc.home())}else{doc.get(id).cloned()};
    if !id.is_empty()&&page.is_none(){return Err(MISSING)}
    if page.as_ref().is_some_and(|p|p["updatedAt"]!=b["updatedAt"]){return Err(CONFLICT)}
    let old=page.as_ref().unwrap_or(&V::Null);
    let at=now().max(old["updatedAt"].as_u64().unwrap_or(0).saturating_add(1));
    if b["action"]=="delete"{return trash::remove(doc,page,at)}
    let s=body(&b["body"])?;
    let fmt=format(b.get("format").or_else(||old.get("format")).unwrap_or(&json!("markdown")))?.to_owned();
    if let Some(p)=page{trash::remember(doc,p)}
    if id=="home"{
        doc.v["noteFormat"]=json!(fmt);
        doc.v["note"]=json!(if s.trim().is_empty(){""}else{s});
        doc.v["noteAt"]=json!(at);
        return Ok(id.to_owned())
    }
    let title=title(&b["title"])?;
    if doc.title_used(title,id){return Err((Code::CONFLICT,"같은 제목의 문서가 있습니다."))}
    if id.is_empty()&&doc.rows("wiki").len()>=100{return Err(LIMIT)}
    parent(doc,id,text(&b["parent"]))?;
    let key=if id.is_empty(){crate::schedule_write::new_uuid().map_err(|_|IO)?}else{id.to_owned()};
    let pages=doc.rows_mut("wiki");
    pages.retain(|p|p["id"]!=key);
    pages.push(json!({"id":key,"title":title,"format":fmt,"body":s,"parent":b["parent"],"updatedAt":at}));
    Ok(key)
}

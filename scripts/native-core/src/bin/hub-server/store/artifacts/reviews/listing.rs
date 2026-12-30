use super::*;
pub(super) fn load(book:&Book,id:&str,terms:&[V])->Result<Response,Fail>{
    let mut items=Vec::new();
    let mut pending=None;
    let mut count=0;
    if files::directory(&book.folder).map_err(|_|denied())?{
        for entry in fs::read_dir(&book.folder).map_err(|_|error())?{
            let name=entry.map_err(|_|error())?.file_name();
            let Some(k)=name.to_str().filter(|s|valid(s))else{continue};
            let mut row=match book.row(k){
                Ok(row)=>row,Err(e) if e.0==Code::NOT_FOUND=>continue,Err(e)=>return Err(e)
            };
            if matches!(text(&row["state"]),"pending"|"uncertain"){count+=1;pending=Some(items.len())}
            row["region"]=region::parse(&row);
            items.push(row);
        }
    }
    if !id.is_empty()&&!items.iter().any(|v|v["id"]==id){return Err(missing())}
    if let Some(i)=pending.filter(|_|count==1){
        let row=&mut items[i];
        if capture::finished(row,terms)&&capture::update(book,row).is_ok(){book.save(row)?}
    }
    items.sort_by_key(|v|std::cmp::Reverse(v["createdAt"].as_u64().unwrap_or_default()));
    let mut summaries=HashMap::new();
    for row in &mut items{
        if !book.remote{
            let sid=text(&row["targetSid"]);
            if valid(sid){
                let resume=summaries.entry(sid.to_owned()).or_insert_with(||{
                    crate::history::resume_source(sid).map(|(agent,cwd)|json!({"agent":agent,"cwd":cwd,"title":row["targetLabel"]}))
                });
                if let Some(value)=resume{row["resume"]=value.clone()}
            }
        }else{*row=book.public(row.take())}
    }
    Ok(response(json!({"items":items}),Code::OK))
}

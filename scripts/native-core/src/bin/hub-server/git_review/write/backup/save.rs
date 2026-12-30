use super::*;
pub(super) fn record(idx:&Index,q:&V,v:&V,auto:bool)->Result<V>{
    if v["unsafeIndex"]==true||rows(v,"staged").iter().any(|r|!stats::allowed(text(&r["path"]))){return Err(DENIED)}
    let before=idx.run(&["write-tree"])?.trim().to_string();
    if !oid(&before){return Err(FAILED)}
    let (tree,n)=capture::tree(idx,v)?;
    let source=if auto{"backup"}else{match text(&q["source"]){"turn"=>"turn","card-reply"=>"card-reply",_=>"manual"}};
    let label=if auto{"복원 전 자동 백업"}else{q["label"].as_str().filter(|s|!s.trim().is_empty()).unwrap_or("수동 백업")};
    let label=label.chars().filter(|c|!c.is_control()).take(120).collect::<String>();
    finish(idx,q,v,auto.then_some(before.as_str()),&tree,n,source,&label,crate::usage::millis() as u64)
}
pub(super) fn finish(idx:&Index,q:&V,v:&V,before:Option<&str>,tree:&str,n:usize,source:&str,label:&str,now:u64)->Result<V>{
    let d=idx.dir;
    let head=text(&v["commits"][0]["hash"]);
    let parent=if let Some(base)=before.filter(|b|*b!=tree){capture::commit(idx,base,head,"index")?}else{head.into()};
    let commit=capture::commit(idx,tree,&parent,label)?;
    let id=crate::schedule_write::new_uuid().map_err(|_|FAILED)?;
    let mut record=json!({"id":id,"ref":format!("refs/hub-checkpoints/{id}"),"treeSha":tree,
        "commitSha":commit,"headSha":head,"branch":v["branch"],"dirtyCount":n,
        "source":source,"termId":text(&q["ownerTerm"]),"sessionId":text(&q["sessionId"]),
        "msgIndex":q["msgIndex"].as_u64(),"label":label,"createdAt":now});
    if let Some(base)=before{record["indexTree"]=json!(base)}
    if source=="turn"{
        if let Some(start)=number(&q["ownerStarted"]){record["termStartedAt"]=start.into()}
    }
    catalog::save(d,&record)?;
    Ok(record)
}

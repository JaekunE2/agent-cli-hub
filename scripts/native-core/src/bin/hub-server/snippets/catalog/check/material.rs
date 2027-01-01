use super::*;

pub(super) fn findings(root:&Path,id:&Path,digest:&str)->R<V>{
    let job=batch::job(root.to_owned(),false)?;
    let path=id.to_string_lossy().replace('\\',"/");
    let row=job["job"]["rows"].as_array().into_iter().flatten()
        .find(|r|r["path"]==path&&r["hash"]==digest).ok_or(STALE)?;
    let check=&row["check"];
    let issues:Vec<_>=check["issues"].as_array().into_iter().flatten().take(20).collect();
    Ok(json!({"score":check["score"],"issues":issues,"missing":check["missing"]}))
}

pub(super) fn material(root:&Path,id:&Path)->R<(String,V,String)>{
    let snap=snapshot::get(&root.join("skills").join(id),false)?;
    let bytes=snap.files.iter().find(|(p,_)|p==Path::new("SKILL.md"))
        .and_then(|(_,d)|d.as_deref()).ok_or(MISS)?;
    let md=std::str::from_utf8(bytes).map_err(|_|BAD)?;
    let check=local::run(id,&snap,None,&V::Null)?;
    if check["issues"].as_array().is_some_and(|a|a.iter().any(|i|i["rule"]=="supply_chain_secret")){
        return Err((Code::BAD_REQUEST,"시크릿 의심 항목을 제거한 뒤 다시 검토하세요."))
    }
    Ok((md.to_owned(),check["issues"].clone(),snap.hash))
}

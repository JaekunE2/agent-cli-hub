use super::*;

// Proposals have no write path. File changes require the Hub's per-file review.
pub(in crate::llm::agent) fn propose(root:&Path,name:&str,args:&V)->Result<V>{
    let path=text(&args["path"]);
    let file=paths::resolve(root,path)?;
    let previous=store::read(&file,256*1024)?;
    let bytes=previous.as_deref().unwrap_or_default();
    if bytes.contains(&0){return Err(BAD.into())}
    let source=std::str::from_utf8(bytes).map_err(|_|BAD)?;
    let mut draft=json!({"status":"proposal","applied":false,"path":path,
        "workspace":args["workspace"].as_u64().unwrap_or(1),"tool":name});
    if name=="write_file"{
        draft["content"]=args["content"].clone();
        draft["append"]=json!(args["append"]==true);
        draft["exists"]=json!(previous.is_some());
    }else{
        let old=text(&args["old_text"]);
        if old.is_empty()||old==text(&args["new_text"]){return Err(BAD.into())}
        let count=source.matches(old).count();
        if count==0||count>1&&args["replace_all"]!=true{return Err(BAD.into())}
        draft["old_text"]=args["old_text"].clone();
        draft["new_text"]=args["new_text"].clone();
        draft["replacements"]=json!(count);
    }
    Ok(draft)
}

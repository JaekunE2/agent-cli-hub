use super::*;

fn eligible(old:&V,new:&V)->bool{
    let complete=|v:&V|v["missing"]==json!([])&&matches!(s(v,"status"),"passed"|"failed");
    complete(old)&&complete(new)&&new["status"]=="passed"&&new["errors"]==0
        &&matches!((old["score"].as_f64(),new["score"].as_f64()),(Some(a),Some(b)) if b>a)
        &&matches!((old["warnings"].as_u64(),new["warnings"].as_u64()),(Some(a),Some(b)) if b<=a)
}

pub(super) fn apply(root:&Path,id:&Path,manifest:&V,digest:&str,md:&str,answer:&str)->R<V>{
    let cfg=&manifest["skillCheck"];
    let check=|body:&str|->R<V>{
        let row=one(root,id,Some(body),true,false,"merged",&cfg["rules"])?;
        if row["hash"]!=digest{return Err(STALE)}
        Ok(row["check"].clone())
    };
    let old=check(md)?;
    let new=check(answer)?;
    let mut response=json!({"ok":true,"saved":false,"before":old["score"],"check":new});
    if !eligible(&old,&new){
        response["answer"]=json!(answer);
        response["baseContent"]=json!(md);
        return Ok(response)
    }
    let _write=WRITE.lock().map_err(|_|IO)?;
    let group=id.iter().next().and_then(|s|s.to_str()).ok_or(BAD)?;
    if !enabled(root,group)?||object(root.join("manifest.json"))?.1["skillCheck"]!=*cfg
        ||snapshot::get(&root.join("skills").join(id),false)?.hash!=digest{return Err(STALE)}
    let backup=save(root,id,md,answer)?;
    response["backup"]=json!(backup);
    response["saved"]=json!(true);
    Ok(response)
}

fn save(root:&Path,id:&Path,md:&str,answer:&str)->R<String>{
    let path=root.join("skills").join(id).join("SKILL.md");
    if text(&path)?.as_deref()!=Some(md){return Err(STALE)}
    for folder in [".sync-backups",".sync-backups/auto-fix"]{
        files::ensure(&root.join(folder)).map_err(|_|IO)?;
    }
    let backup=format!(".sync-backups/auto-fix/{}-{}/SKILL.md",crate::usage::millis(),
        &hash(&id.to_string_lossy())[..12]);
    put(&root.join(&backup),md,None)?;
    put(&path,answer,Some(md))?;
    Ok(backup)
}

#[cfg(test)]
mod tests;

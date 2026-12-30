use super::*;
pub fn save(path:&Path,body:&str,old:Option<&str>,file:File,meta:&V)->R<()>{
    if old==Some(body){return file.save(meta)}
    put(path,body,old)?;
    if let Err(err)=file.save(meta){
        if let Some(old)=old{
            put(path,old,Some(body))?
        }else{
            let guard=File::open(path)?;
            if text(path)?.as_deref()!=Some(body){return Err(STALE)}
            guard.remove()?;
            if path.file_name().is_some_and(|n|n=="SKILL.md"){
                let _=fs::remove_dir(path.parent().ok_or(IO)?);
            }
        }
        return Err(err)
    }
    Ok(())
}
pub fn remove(root:&Path,dest:&Path,skill:bool,n:&str,file:File,mut meta:V)->R<()>{
    let exists=if skill{files::directory(dest).map_err(|_|IO)?}else{text(dest)?.is_some()};
    if !exists{return Err(MISS)}
    let key=if skill{"skills"}else{"rules"};
    if let Some(m)=meta[key].as_object_mut(){m.remove(n);}
    if skill{
        if meta["removedSkills"].is_null(){meta["removedSkills"]=json!([])}
        let removed=meta["removedSkills"].as_array_mut().ok_or(IO)?;
        let lower=json!(n.to_lowercase());
        if !removed.contains(&lower){removed.push(lower)}
    }
    let backup=root.join(".sync-backups");
    files::ensure(&backup).map_err(|_|IO)?;
    let folder=backup.join("deleted");
    files::ensure(&folder).map_err(|_|IO)?;
    let dst=folder.join(format!("{n}-{}",crate::schedule_write::new_uuid().map_err(|_|IO)?));
    fs::rename(dest,&dst).map_err(|_|IO)?;
    if let Err(e)=file.save(&meta){
        if !dest.try_exists().map_err(|_|IO)?{fs::rename(dst,dest).map_err(|_|IO)?}
        return Err(e)
    }
    Ok(())
}

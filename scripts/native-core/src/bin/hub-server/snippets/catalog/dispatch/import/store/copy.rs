use super::*;
pub fn skill(root:&Path,b:&V,cli:&str,src:&Path,n:&str,token:&str)->R<()>{
    let snapshot=check::snapshot::get(src,false)?;
    let dir=root.join("skills");
    if !files::directory(&dir).map_err(|_|IO)?{return Err(IO)}
    let dest=dir.join(n);
    if dest.symlink_metadata().is_ok(){return Err(STALE)}
    let staging=tempfile::Builder::new().prefix(".import-").tempdir_in(&dir).map_err(|_|IO)?;
    let staged=staging.path().join(n);
    fs::create_dir(&staged).map_err(|_|IO)?;
    for (rel,data) in snapshot.files{
        let p=staged.join(&rel);
        let key=rel.file_name().and_then(|v|v.to_str()).ok_or(BAD)?.to_ascii_lowercase();
        if matches!(key.as_str(),".token"|".env"|"credentials.json"|"auth.json"|"id_rsa"|"id_ed25519")||
            key.ends_with(".pem")||key.ends_with(".key")||key.starts_with(".env."){
            return Err(source::PROTECTED)
        }
        if let Some(bytes)=data{
            if std::str::from_utf8(&bytes).is_ok_and(|s|crate::redaction::clean(s,token)!=s){
                return Err(source::PROTECTED)
            }
            fs::write(p,bytes).map_err(|_|IO)?
        }else{fs::create_dir(p).map_err(|_|IO)?}
    }
    if !staged.join("SKILL.md").is_file(){return Err(STALE)}
    let (file,mut meta)=object(root.join("manifest.json"))?;
    if !meta["skills"].is_null()&&!meta["skills"].is_object(){return Err(IO)}
    if !meta["skills"][n].is_null(){return Err(STALE)}
    meta["skills"][n]=json!({"enabled":b["enabled"]==true,"targets":targets(b,false),"sources":[cli]});
    if let Some(removed)=meta["removedSkills"].as_array_mut(){
        removed.retain(|v|!v.as_str().is_some_and(|s|s.to_lowercase()==n.to_lowercase()))
    }
    fs::rename(&staged,&dest).map_err(|_|STALE)?;
    if let Err(e)=file.save(&meta){
        let _=fs::rename(dest,staged);
        return Err(e)
    }
    Ok(())
}

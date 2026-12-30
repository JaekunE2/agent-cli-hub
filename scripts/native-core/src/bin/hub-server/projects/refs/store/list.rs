use super::*;
pub(super) fn entry(file:&Path,pinned:bool,remote:bool)->Option<V>{
    let name=file.file_name()?.to_str()?;
    let ext=file.extension().and_then(|x|x.to_str()).map(|x|format!(".{}",x.to_ascii_lowercase())).unwrap_or_default();
    let m=file.symlink_metadata().ok()?;
    if !m.is_file()||m.len()>MAX as u64{return None}
    let updated=m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as u64;
    let image=matches!(&*ext,".png"|".jpg"|".jpeg"|".gif"|".bmp"|".svg"|".webp");
    let mut row=json!({"name":name,"pinned":pinned,"size":m.len(),"mtime":updated,"ext":ext,"isImage":image});
    if !remote{row["path"]=json!(file)}
    Some(row)
}
pub(in crate::projects::refs) fn files(dir:&Path,remote:bool,token:&str)->Result<Vec<V>>{
    let pinned=pins::load(dir)?;
    let mut files=vec![];
    for f in fs::read_dir(dir).map_err(|_|failure())?{
        let file=f.map_err(|_|failure())?.path();
        let Some(name)=file.file_name().and_then(|n|n.to_str())else{continue};
        if scope::name(&json!(name)).is_err()||remote&&!scope::public(name,token){continue}
        if let Some(row)=entry(&file,pinned.contains(name),remote){files.push(row)}
    }
    files.sort_by(|a,b|b["pinned"].as_bool().cmp(&a["pinned"].as_bool())
        .then(b["mtime"].as_u64().cmp(&a["mtime"].as_u64())).then(s(&a["name"]).cmp(s(&b["name"]))));
    Ok(files)
}

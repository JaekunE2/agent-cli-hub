use super::*;
fn valid(id:&str)->bool{
    id.len()==36&&id.bytes().enumerate().all(|(i,c)|if [8,13,18,23].contains(&i){c==b'-'}else{c.is_ascii_hexdigit()})
}
fn path(id:&str)->Result<PathBuf>{
    if !valid(id){return Err(BAD)}
    let dir=std::env::current_dir().map_err(|_|IO)?.join("data/preview-videos");
    if !crate::library::files::directory(&dir).map_err(|_|IO)?{
        std::fs::create_dir(&dir).map_err(|_|IO)?;
        if !crate::library::files::directory(&dir).map_err(|_|IO)?{return Err(IO)}
    }
    Ok(dir.join(format!("{id}.webm")))
}
pub(crate) fn matches(v:&V,id:&str)->bool{
    v["videoId"]==id||v["videoId"].is_null()&&v["id"]==id
}
pub(crate) fn save(key:&str,id:&str,entry:&str,bytes:&[u8])->Result<()>{
    let _lock=EDIT.lock().map_err(|_|IO)?;
    let file=open(key)?;
    let mut list=file.read().map_err(|e|e.0)?.unwrap_or_else(||json!([]));
    let rows=list.as_array_mut().ok_or(IO)?;
    let mut found=false;
    for r in rows.iter_mut().filter(|v|matches(v,id)){
        r["video"]=true.into();
        found=true;
    }
    if !found{
        rows.insert(0,json!({"id":id,"videoId":id,"video":true,"videoOnly":true,
            "at":crate::usage::millis(),"entry":entry,"devices":[]}));
    }
    let path=path(id)?;
    crate::library::files::create(&path,bytes).map_err(|_|IO)?;
    if let Err(e)=file.save(&list){
        if crate::library::files::read(&path,bytes.len()).ok().flatten().as_deref()==Some(bytes){
            let _=remove(id);
        }
        return Err(e.0)
    }
    Ok(())
}
pub(crate) fn bytes(keys:&[String],id:&str)->Result<Vec<u8>>{
    if !valid(id){return Err(BAD)}
    for k in keys{
        if rows(&read(k)?).iter().any(|r|r["video"]==true&&matches(r,id)){
            return crate::library::files::read(&path(id)?,32<<20).map_err(|_|IO)?.ok_or(MISSING)
        }
    }
    Err(MISSING)
}
pub(super) fn remove(id:&str)->Result<()>{
    let p=path(id)?;
    if crate::history::files::plain(&p).is_some_and(|m|m.is_file()){
        File::open(p).and_then(|f|f.remove()).map_err(|e|e.0)?;
    }
    Ok(())
}

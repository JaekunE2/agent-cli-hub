use super::*;
const MAX:usize=16*1024*1024;
static WRITE:std::sync::Mutex<()>=std::sync::Mutex::new(());
fn path()->Result<PathBuf,Fail>{
    let root=std::env::current_dir().map_err(|_|error())?;
    if !files::directory(&root).unwrap_or(false){return Err(error())}
    Ok(root.join("artifacts-store.json"))
}
fn load(file:&Path)->Result<(Option<Vec<u8>>,V),Fail>{
    let bytes=files::read(file,MAX).map_err(|_|error())?;
    let db=match bytes.as_ref(){
        None=>json!({}),
        Some(v)=>disk::parse(v).filter(V::is_object).ok_or_else(error)?,
    };
    Ok((bytes,db))
}
fn validate(entry:&V)->Result<(),Fail>{
    if !entry.is_object()||!entry["pinned"].is_array()||!entry["hidden"].is_array(){return Err(error())}
    Ok(())
}
pub(super) fn all()->Option<V>{load(&path().ok()?).ok().map(|a|a.1)}
pub(super) fn read(key:&str)->Result<V,Fail>{
    let mut db=load(&path()?)?.1;
    if let Some(entry)=db.get_mut(key){
        validate(entry)?;
        return Ok(entry.take())
    }
    Ok(json!({"pinned":[],"hidden":[]}))
}

pub(super) fn change(key:&str,f:impl FnOnce(&mut V)->Result<V,Fail>)->Result<V,Fail>{
    let _lock=WRITE.lock().map_err(|_|error())?;
    let file=path()?;
    let (old,mut db)=load(&file)?;
    if db.get(key).is_none(){db[key]=json!({"pinned":[],"hidden":[]})}
    validate(&db[key])?;
    let result=f(&mut db[key])?;
    let bytes=serde_json::to_vec_pretty(&db).map_err(|_|error())?;
    if bytes.len()>MAX{return Err(error())}
    match old{
        Some(v)=>files::edit(&file,&bytes,&v),
        None=>files::create(&file,&bytes)
    }.map_err(|_|changed())?;
    Ok(result)
}

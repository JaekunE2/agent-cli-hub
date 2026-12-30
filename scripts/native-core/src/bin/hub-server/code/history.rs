use super::*;
pub(super) fn data()->Result<PathBuf>{
    let dir=std::env::current_dir().map_err(|_|io())?.join("data");
    files::ensure(&dir).map_err(|_|io())?;
    Ok(dir)
}
fn folder(r:&Root,f:&File,create:bool)->Result<PathBuf>{
    let parent=data()?.join("code-history");
    let key=digest(json!([r.dir,f.rel]).to_string().as_bytes());
    let dir=parent.join(key);
    if create{
        for p in [&parent,&dir]{files::ensure(p).map_err(|_|io())?}
    }
    Ok(dir)
}
fn valid(id:&str)->bool{
    id.split_once('-').is_some_and(|(t,u)|t.len()==13&&t.bytes().all(|c|c.is_ascii_digit())&&crate::history::files::valid(u))
}
fn ids(dir:&Path)->Result<Vec<String>>{
    if !files::directory(dir).map_err(|_|denied())?{return Ok(Vec::new())}
    let mut list:Vec<_>=fs::read_dir(dir).map_err(|_|io())?.flatten()
        .filter_map(|e|e.file_name().into_string().ok()).filter(|s|valid(s)).collect();
    list.sort_unstable_by(|a,b|b.cmp(a));
    Ok(list)
}
pub(super) fn version(r:&Root,f:&File,id:&str)->Result<Vec<u8>>{
    let dir=folder(r,f,false)?;
    if !valid(id)||!files::directory(&dir).map_err(|_|denied())?{return Err(bad())}
    files::read(&dir.join(id),2*MIB).map_err(|_|io())?.ok_or_else(missing)
}
pub(super) fn list(r:&Root,f:&File,id:&str)->Result<V>{
    if !id.is_empty(){
        let content=String::from_utf8(version(r,f,id)?).map_err(|_|bad())?;
        return Ok(json!({"ok":true,"content":content}))
    }
    let mut list=ids(&folder(r,f,false)?)?;
    list.truncate(30);
    Ok(json!({"ok":true,"ids":list}))
}
pub(super) fn backup(r:&Root,f:&File,old:&[u8])->Result<()>{
    let dir=folder(r,f,true)?;
    let all=ids(&dir)?;
    let mut now=std::time::UNIX_EPOCH.elapsed().map_err(|_|io())?.as_millis();
    if let Some(last)=all.first(){
        if version(r,f,last)?==old{return Ok(())}
        now=now.max(last[..13].parse::<u128>().unwrap_or_default()+1);
    }
    files::create(&dir.join(format!("{now}-{}",uuid()?)),old).map_err(|_|io())?;
    for previous in all.iter().skip(29){
        let p=dir.join(previous);
        if plain(&p).is_some_and(|m|m.is_file()){let _=fs::remove_file(p);}
    }
    Ok(())
}

use super::*;
use serde_json::{json,Value};

fn key(path:&Path)->Result<String,Error>{
    // Node realpathSync keeps the caller's case, unlike Windows canonicalize.
    let path:PathBuf=path.components().collect();
    let s=path.to_str().ok_or(Error::Invalid)?;
    #[cfg(windows)]
    let s=s.replace('/',r"\").replacen(r"\\?\UNC\",r"\\",1);
    #[cfg(windows)]
    let s=s.strip_prefix(r"\\?\").unwrap_or(&s);
    Ok(file::digest(s.as_bytes()))
}
fn write(path:&Path,body:&[u8])->Result<(),Error>{
    use io::Write;
    let mut opts=fs::OpenOptions::new();
    #[cfg(unix)]{
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f=opts.create_new(true).write(true).open(path)?;
    f.write_all(body)?;
    Ok(f.sync_all()?)
}
pub(super) fn prepare(source:&Path,dir:&Path,items:Pending,local:bool)->Result<(),Error>{
    if plain(dir)?.is_some(){return Err(Error::Used)}
    let tmp=tempfile::Builder::new().prefix(".prepare-").tempdir_in(dir.parent().ok_or(Error::Invalid)?)?;
    let mut files=json!({});
    for (name,body) in items{
        if !NAMES.contains(&name)||files.get(name).is_some(){return Err(Error::Invalid)}
        write(&tmp.path().join(name),&body)?;
        files[name]=json!(file::digest(&body));
    }
    if files.get("config.json").is_none(){return Err(Error::Invalid)}
    let bytes=serde_json::to_vec(&json!({"local":local,"key":key(source)?,"files":files}))?;
    write(&tmp.path().join("manifest"),&bytes)?;
    fs::rename(tmp.path(),dir)?;
    let _=tmp.keep();
    Ok(())
}
pub(super) fn read(source:&Path,dir:&Path,local:bool)->Result<Value,Error>{
    let manifest=dir.join("manifest");
    if !plain(dir)?.is_some_and(|m|m.is_dir())||
       !plain(&manifest)?.is_some_and(|m|m.is_file()&&m.len()<=4096){return Err(Error::Used)}
    let mut data:Value=serde_json::from_slice(&fs::read(manifest)?)?;
    if data["local"].as_bool().unwrap_or(false)!=local||!local&&data["files"].get("schedules.json").is_some(){return Err(Error::Used)}
    if data["key"]!=key(source)?&&data["key"]!=key(&source.canonicalize()?)?{return Err(Error::Used)}
    let files=data.get_mut("files").ok_or(Error::Used)?.take();
    let entries=files.as_object().ok_or(Error::Used)?;
    if !entries.contains_key("config.json")||
        entries.iter().any(|(n,h)|!NAMES.contains(&n.as_str())||!h.is_string()){return Err(Error::Used)}
    for item in fs::read_dir(dir)?{
        let name=item?.file_name();
        let name=name.to_str().ok_or(Error::Used)?;
        if name!="manifest"&&!entries.contains_key(name){return Err(Error::Used)}
    }
    Ok(files)
}
pub(super) fn destination(target:&Path)->Result<PathBuf,Error>{
    let mut raw=[0;16];
    getrandom::fill(&mut raw).map_err(|_|Error::Invalid)?;
    Ok(target.join(format!(".import-pending-{:x}",u128::from_le_bytes(raw))))
}

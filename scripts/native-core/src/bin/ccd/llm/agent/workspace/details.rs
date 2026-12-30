use super::*;
pub(in crate::llm::agent) fn info(root:&Path,rel:&str)->Result<V>{
    let f=paths::resolve(root,rel)?;
    store::directory(f.parent().ok_or(BAD)?)?;
    match fs::symlink_metadata(&f){
        Ok(m) if m.is_dir()=>{
            store::directory(&f)?;
            Ok(json!({"path":rel,"exists":true,"kind":"directory"}))
        },
        Ok(m) if m.is_file()=>{
            if m.len()>1024*1024||store::read(&f,1024*1024)?.is_none(){return Err(BAD.into())}
            Ok(json!({"path":rel,"exists":true,"kind":"file","size":m.len()}))
        },
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(json!({"path":rel,"exists":false})),
        _=>Err(BAD.into())
    }
}
pub(in crate::llm::agent) fn batch(root:&Path,b:&V)->Result<V>{
    let files=list(&b["paths"]);
    if !(1..=5).contains(&files.len()){return Err(BAD.into())}
    let mut out=vec![];
    for p in files{
        let mut item=excerpt(root,p.as_str().ok_or(BAD)?,b)?;
        item["path"]=p.clone();
        out.push(item);
    }
    Ok(json!({"files":out}))
}

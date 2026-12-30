use super::*;
use std::io::{Read,Write};
use crate::archive::file::checked;

pub fn absolute(s:&str)->Result<PathBuf,String>{
    if !Path::new(s).is_absolute()||s.replace('/',r"\").starts_with(r"\\")||
        s.chars().any(char::is_control)||s.contains("..\\")||s.contains("../"){
        return Err(BAD.into())
    }
    let p=Path::new(s);
    if p.components().any(|v|matches!(v,std::path::Component::ParentDir)
        ||matches!(v,std::path::Component::Normal(n) if n.to_string_lossy().contains(':'))){return Err(BAD.into())}
    Ok(p.components().collect())
}
pub fn directory(path:&Path)->Result<bool,String>{
    let ancestors:Vec<_>=path.ancestors().collect();
    for dir in ancestors.into_iter().rev(){
        let exists=crate::settings::check(dir,true).map_err(|_|BAD)?;
        if !exists{return Ok(false)}
    }
    Ok(true)
}
pub fn ensure(path:&Path)->Result<(),String>{
    if directory(path)?{return Ok(())}
    if !directory(path.parent().ok_or(BAD)?)?{return Err(BAD.into())}
    #[cfg(unix)]{
        use std::os::unix::fs::DirBuilderExt;
        fs::DirBuilder::new().mode(0o700).create(path).map_err(|_|BAD.into())
    }
    #[cfg(not(unix))]
    fs::create_dir(path).map_err(|_|BAD.into())
}

pub fn read(path:&Path,max:usize)->Result<Option<Vec<u8>>,String>{
    let m=match path.symlink_metadata(){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Ok(None),
        m=>m.map_err(|_|BAD)?
    };
    if m.len()>max as u64{return Err(BAD.into())}
    let mut f=checked(path,m.len()).ok_or(BAD)?.take(m.len()+1);
    let mut buf=Vec::with_capacity(m.len() as usize);
    f.read_to_end(&mut buf).map_err(|_|BAD)?;
    if buf.len()!=m.len() as usize{return Err(BAD.into())}
    Ok(Some(buf))
}
fn temp(path:&Path,body:&[u8])->Result<tempfile::NamedTempFile,String>{
    let parent=path.parent().ok_or(BAD)?;
    if !directory(parent)?{return Err(BAD.into())}
    let mut t=tempfile::NamedTempFile::new_in(parent).map_err(|_|BAD)?;
    t.write_all(body).map_err(|_|BAD)?;
    t.as_file().sync_all().map_err(|_|BAD)?;
    Ok(t)
}
pub fn create(path:&Path,body:&[u8])->Result<(),String>{
    temp(path,body)?.persist_noclobber(path).map(|_|()).map_err(|_|"같은 이름의 문서가 있습니다.".into())
}
pub fn atomic(path:&Path,body:&[u8])->Result<(),String>{
    temp(path,body)?.persist(path).map(|_|()).map_err(|_|BAD.into())
}
pub fn edit(path:&Path,body:&[u8],old:&[u8])->Result<(),String>{
    let file=temp(path,body)?;
    if read(path,old.len())?.as_deref()!=Some(old){return Err(REFRESH.into())}
    file.persist(path).map(|_|()).map_err(|_|BAD.into())
}

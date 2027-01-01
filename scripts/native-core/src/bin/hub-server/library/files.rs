use super::*;
use std::io::{Read,Write};
use crate::archive::file::checked;
#[cfg(test)] mod tests;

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
fn temp(path:&Path,body:&[u8])->Result<(tempfile::NamedTempFile,PathBuf),String>{
    let parent=path.parent().ok_or(BAD)?;
    if !directory(parent)?{return Err(BAD.into())}
    // tempfile passes both paths directly to MoveFileExW, including long history names.
    #[cfg(windows)]
    let parent=parent.canonicalize().map_err(|_|BAD)?;
    let target=parent.join(path.file_name().ok_or(BAD)?);
    let mut t=tempfile::NamedTempFile::new_in(parent).map_err(|_|BAD)?;
    t.write_all(body).map_err(|_|BAD)?;
    t.as_file().sync_all().map_err(|_|BAD)?;
    Ok((t,target))
}
pub fn create(path:&Path,body:&[u8])->Result<(),String>{
    let (file,target)=temp(path,body)?;
    file.persist_noclobber(target).map(|_|()).map_err(|e|match e.error.kind(){
        std::io::ErrorKind::AlreadyExists=>"같은 이름의 문서가 있습니다.",
        _=>BAD,
    }.into())
}
pub fn atomic(path:&Path,body:&[u8])->Result<(),String>{
    let (file,target)=temp(path,body)?;
    file.persist(target).map(|_|()).map_err(|_|BAD.into())
}
pub fn edit(path:&Path,body:&[u8],old:&[u8])->Result<(),String>{
    let (file,target)=temp(path,body)?;
    if read(path,old.len())?.as_deref()!=Some(old){return Err(REFRESH.into())}
    file.persist(target).map(|_|()).map_err(|_|BAD.into())
}

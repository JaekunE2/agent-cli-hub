use super::*;
use std::io::ErrorKind;

const MAX:u64=16*1024*1024;
#[path="../../../../scheduler/archive/file.rs"]
mod files;

pub(crate) fn directory(path:&Path)->Result<()>{
    let raw=path.to_str().ok_or(BAD)?;
    if !path.is_absolute()||raw.starts_with("\\\\")||raw.starts_with("//")||
        path.components().any(|c|c==std::path::Component::ParentDir){return Err(BAD.into())}
    for p in path.ancestors(){
        if !files::directory(p){return Err(BAD.into())}
    }
    Ok(())
}

pub(in crate::llm) fn pinned(path:&Path)->Result<fs::File>{
    directory(path.parent().ok_or(BAD)?)?;
    let m=path.symlink_metadata().map_err(|_|BAD)?;
    files::checked(path,m.len()).ok_or_else(||BAD.into())
}

pub(in crate::llm) fn safe_file(path:&Path)->bool{
    let Ok(m)=path.symlink_metadata()else{return false};
    files::checked(path,m.len()).is_some()
}

pub(crate) fn read(path:&Path,max:usize)->Result<Option<Vec<u8>>>{
    directory(path.parent().ok_or(BAD)?)?;
    if path.file_name().and_then(|n|n.to_str()).is_none_or(|n|n.contains(':')){return Err(BAD.into())}
    let meta=match path.symlink_metadata(){
        Err(e) if e.kind()==ErrorKind::NotFound=>return Ok(None),
        Ok(m) if m.is_file()&&files::plain(&m)&&m.len()<=max as u64=>m,
        _=>return Err(BAD.into())
    };
    files::read(path,&json!({"size":meta.len()}),false).map(Some).ok_or_else(||BAD.into())
}

pub(crate) fn save(path:&Path,before:Option<&[u8]>,after:&[u8])->Result<()>{
    let dir=path.parent().ok_or(BAD)?;
    directory(dir)?;
    let mut draft=tempfile::NamedTempFile::new_in(dir).map_err(|_|BAD)?;
    draft.write_all(after).and_then(|_|draft.as_file().sync_all()).map_err(|_|BAD)?;
    if read(path,1024*1024)?.as_deref()!=before{return Err("저장 전에 파일이 바뀌었습니다.".into())}
    if before.is_some(){draft.persist(path).map_err(|_|BAD)?}
    else{draft.persist_noclobber(path).map_err(|_|BAD)?};
    Ok(())
}

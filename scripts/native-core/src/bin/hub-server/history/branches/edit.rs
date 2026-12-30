use super::*;
use std::io::{self,Read,Seek,SeekFrom,Write};
use tempfile::NamedTempFile;
mod mutate;
mod reverse;
pub(super) use reverse::Saved;
pub(super) fn write(s:&Snapshot,q:&Input)->Result<Saved>{
    if !s.unchanged(){return Err(stale())}
    let path=&s.src.path;
    let backup=std::env::current_dir().ok().map(|p|p.join(".session-backups")).ok_or_else(stale)?;
    let mut f=crate::archive::file::checked(path,s.size).ok_or_else(stale)?;
    let mut stage=||->io::Result<_>{
        let mut target=NamedTempFile::new_in(path.parent().unwrap())?;
        if io::copy(&mut Read::by_ref(&mut f).take(s.pos),&mut target)?!=s.pos{return Ok(None)}
        if q.mode=="save"{
            let len=s.end-s.pos;
            if len>8*1024*1024{return Ok(None)}
            let mut bytes=vec![0u8;len as usize];
            f.read_exact(&mut bytes)?;
            let Some(row)=mutate::line(&bytes,s,&q.request)else{return Ok(None)};
            target.write_all(&row)?;
            if io::copy(&mut f,&mut target)?!=s.size-s.end{return Ok(None)}
        }
        target.as_file().sync_all()?;
        Ok(Some(target))
    };
    let target=stage().ok().flatten().ok_or_else(stale)?;
    paths::ensure(&backup).map_err(|_|stale())?;
    let backup=backup.join(format!("{}-{}.jsonl",q.id,uuid()?));
    let mut save=||->io::Result<()>{
        f.seek(SeekFrom::Start(0))?;
        let mut file=NamedTempFile::new_in(backup.parent().unwrap())?;
        if io::copy(&mut f,&mut file)?!=s.size{return Err(io::ErrorKind::InvalidData.into())}
        file.as_file().sync_all()?;
        file.persist_noclobber(&backup)?;
        Ok(())
    };
    save().map_err(|_|fail("원본 백업에 실패해 대화를 수정하지 않았습니다."))?;
    if !s.unchanged(){return Err(stale())}
    drop(f);
    Saved::publish(target,s,backup)
}

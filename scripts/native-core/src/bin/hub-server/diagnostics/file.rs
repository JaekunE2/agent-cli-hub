use super::*;
use std::{fs::OpenOptions,path::Path,io::{self,Seek,SeekFrom,Write}};
const LIMIT:u64=8*1024*1024;
pub(super) fn append(path:&Path,rows:&[Value])->Option<()>{
    if let Ok(m)=path.symlink_metadata(){
        if !m.is_file()||!crate::archive::file::plain(&m){return None}
    }
    let mut options=OpenOptions::new();
    options.read(true).write(true).create(true);
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ);
        options.custom_flags(windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT);
    }
    #[cfg(unix)]{
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut f=options.open(path).ok()?;
    if !f.metadata().ok()?.is_file()||!crate::archive::file::single(&f){return None}
    let size=f.metadata().ok()?.len();
    if size>=LIMIT{
        let dir=path.parent()?.canonicalize().or_else(|_|std::env::current_dir()).ok()?;
        let mut tmp=tempfile::NamedTempFile::new_in(dir).ok()?;
        if io::copy(&mut f,&mut tmp).ok()?!=size{return None}
        tmp.as_file().sync_all().ok()?;
        tmp.persist(path.with_file_name("server.log.previous.log")).ok()?;
        if f.metadata().ok()?.len()!=size{return None}
        f.set_len(0).ok()?;
    }
    f.seek(SeekFrom::End(0)).ok()?;
    for v in rows{writeln!(f,"{v}").ok()?}
    Some(())
}

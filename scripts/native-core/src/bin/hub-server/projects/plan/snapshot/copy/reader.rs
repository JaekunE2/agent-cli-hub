use super::*;
// A CLI may keep stderr open in this directory. Only the automatic snapshot can
// share an existing writer. The file must stay the same size and timestamp.
fn open(path:&Path,size:u64,automatic:bool)->Option<fs::File>{
    let file=file::checked(path,size);
    if !automatic||file.is_some(){return file}
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_OPEN_REPARSE_POINT,FILE_SHARE_READ,FILE_SHARE_WRITE};
        let shared=fs::OpenOptions::new().read(true).custom_flags(FILE_FLAG_OPEN_REPARSE_POINT)
            .share_mode(FILE_SHARE_READ|FILE_SHARE_WRITE).open(path).ok()?;
        let m=shared.metadata().ok()?;
        if !m.is_file()||!file::plain(&m)||m.len()!=size||!file::single(&shared){return None}
        return Some(shared)
    }
    #[cfg(not(windows))]
    None
}
pub(super) fn copy(src:&Path,dst:&Path,len:u64,stamp:SystemTime,auto:bool)->Result<()>{
    if !files::directory(src.parent().ok_or_else(io)?).map_err(|_|io())?{return Err(io())}
    let file=open(src,len,auto).ok_or_else(io)?;
    let m=file.metadata().map_err(|_|io())?;
    if m.modified().ok()!=Some(stamp){return Err(stale())}
    let mut f=fs::File::create_new(dst).map_err(|_|io())?;
    if std::io::copy(&mut (&file).take(len),&mut f).map_err(|_|io())?!=len{return Err(stale())}
    let after=file.metadata().map_err(|_|io())?;
    if after.len()!=len||after.modified().ok()!=Some(stamp)||!file::single(&file){return Err(stale())}
    #[cfg(unix)]{
        use std::os::unix::fs::PermissionsExt;
        f.set_permissions(fs::Permissions::from_mode(m.permissions().mode()&0o777)).map_err(|_|io())?;
    }
    Ok(())
}

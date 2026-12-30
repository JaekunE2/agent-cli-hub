use super::*;
use sha2::{Digest,Sha256};

pub(super) fn lock(target:&Path)->Result<fs::File,Error>{
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_DELETE_ON_CLOSE;
        fs::OpenOptions::new().create_new(true).write(true).share_mode(0)
            .custom_flags(FILE_FLAG_DELETE_ON_CLOSE).open(target.join(".import-lock")).map_err(|_|Error::Used)
    }
    #[cfg(unix)]{
        let file=fs::File::open(target)?;
        file.try_lock().map_err(|_|Error::Used)?;
        Ok(file)
    }
}

pub(super) fn digest(body:&[u8])->String{
    Sha256::digest(body).iter().map(|b|format!("{b:02x}")).collect()
}
pub(super) fn matches(path:&Path,expected:&str)->Result<bool,Error>{
    use io::Read;
    let Some(m)=plain(path)? else{return Ok(false)};
    if !m.is_file()||m.len()>64*1024*1024||expected.len()!=64{return Ok(false)}
    let mut f=fs::File::open(path)?.take(m.len()+1);
    let mut h=Sha256::new();
    let mut bytes=[0;32768];
    loop{
        let n=f.read(&mut bytes)?;
        if n==0{break}
        h.update(&bytes[..n]);
    }
    Ok(f.limit()==1&&h.finalize().iter().map(|b|format!("{b:02x}")).collect::<String>()==expected)
}

#[cfg(windows)]
fn identity(f:&fs::File)->Option<(u64,u64)>{
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::*;
    let mut info=BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the file handle is borrowed until the call returns.
    if unsafe{GetFileInformationByHandle(f.as_raw_handle(),&mut info)}==0{return None}
    let index=(u64::from(info.nFileIndexHigh)<<32)|u64::from(info.nFileIndexLow);
    (index!=0).then_some((u64::from(info.dwVolumeSerialNumber),index))
}
#[cfg(unix)]
fn identity(f:&fs::File)->Option<(u64,u64)>{
    use std::os::unix::fs::MetadataExt;
    let m=f.metadata().ok()?;
    Some((m.dev(),m.ino()))
}
pub(super) fn same(src:&Path,dst:&Path)->bool{
    let (Ok(a),Ok(b))=(fs::File::open(src),fs::File::open(dst)) else{return false};
    identity(&a).is_some_and(|id|identity(&b)==Some(id))
}

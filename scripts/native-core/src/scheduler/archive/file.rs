use super::*;
use std::io::Read;
pub fn plain(m:&fs::Metadata)->bool{
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return false}
    }
    !m.is_symlink()
}
#[cfg(windows)]
pub(crate) fn single(file:&fs::File)->bool{
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::*;
    let mut info=BY_HANDLE_FILE_INFORMATION::default();
    // The borrowed handle remains live for the duration of this call.
    let ok=unsafe{GetFileInformationByHandle(file.as_raw_handle(),&mut info)};
    ok!=0&&info.nNumberOfLinks==1&&info.dwFileAttributes&FILE_ATTRIBUTE_REPARSE_POINT==0
}
#[cfg(unix)]
pub(crate) fn single(file:&fs::File)->bool{
    use std::os::unix::fs::MetadataExt;
    file.metadata().is_ok_and(|m|m.nlink()==1)
}
pub fn open(path:&Path,size:u64)->Option<fs::File>{
    if size>MAX{return None}
    checked(path,size)
}
pub fn checked(path:&Path,size:u64)->Option<fs::File>{
    let m=path.symlink_metadata().ok()?;
    if !plain(&m)||!m.is_file()||m.len()!=size{return None}
    let mut opts=fs::OpenOptions::new();
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        opts.custom_flags(windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT).share_mode(1);
    }
    let f=opts.read(true).open(path).ok()?;
    if !single(&f)||f.metadata().ok()?.len()!=size{return None}
    Some(f)
}
pub fn read(path:&Path,r:&V,source:bool)->Option<Vec<u8>>{
    let size=r["size"].as_u64()?;
    let mut f=open(path,size)?;
    let before=f.metadata().ok()?.modified().ok()?;
    if source{
        let time=before.duration_since(std::time::UNIX_EPOCH).ok()?;
        let ms=time.as_secs() as f64*1000.+time.subsec_nanos() as f64/1e6;
        if (ms-r["mtimeMs"].as_f64()?).abs()>0.0005{return None}
    }
    let mut bytes=vec![0;size as usize];
    f.read_exact(&mut bytes).ok()?;
    let after=f.metadata().ok()?;
    if after.len()!=size||after.modified().ok()?!=before||!single(&f){return None}
    Some(bytes)
}
pub fn directory(dir:&Path)->bool{
    dir.symlink_metadata().is_ok_and(|m|m.is_dir()&&plain(&m))
}


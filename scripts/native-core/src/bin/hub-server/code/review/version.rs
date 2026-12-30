use std::{fs::File,io::Read,path::Path,time::SystemTime};

#[derive(PartialEq)]
pub(super) struct Version{
    pub(super) identity:(u64,u64),
    pub(super) modified:SystemTime,
    pub source:String,
}

pub(super) fn read(path:&Path)->Option<Version>{
    let size=path.symlink_metadata().ok()?.len();
    if size>super::MIB as u64{return None}
    let mut file=crate::archive::file::checked(path,size)?;
    let modified=file.metadata().ok()?.modified().ok()?;
    let mut source=String::new();
    (&mut file).take(size+1).read_to_string(&mut source).ok()?;
    if source.len() as u64!=size||source.contains('\0')||file.metadata().ok()?.modified().ok()?!=modified||
        !crate::archive::file::single(&file){return None}
    Some(Version{identity:identity(&file)?,modified,source})
}

#[cfg(windows)]
pub(crate) fn identity(file:&File)->Option<(u64,u64)>{
    use std::os::windows::io::AsRawHandle;
    use windows_sys::Win32::Storage::FileSystem::*;
    let mut info=BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: file owns the borrowed handle throughout this call.
    if unsafe{GetFileInformationByHandle(file.as_raw_handle(),&mut info)}==0{return None}
    let index=(u64::from(info.nFileIndexHigh)<<32)|u64::from(info.nFileIndexLow);
    (index!=0).then_some((u64::from(info.dwVolumeSerialNumber),index))
}
#[cfg(unix)]
pub(crate) fn identity(file:&File)->Option<(u64,u64)>{
    use std::os::unix::fs::MetadataExt;
    let m=file.metadata().ok()?;
    Some((m.dev(),m.ino()))
}

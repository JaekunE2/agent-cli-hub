use serde_json::Value;
use std::{path::Path,fs};

#[cfg(windows)]
fn fixed(path:&Path)->bool{
    use windows_sys::Win32::Storage::FileSystem::GetDriveTypeW;
    let Some(s)=path.to_str() else{return false};
    let bytes=s.as_bytes();
    if bytes.len()<3||!bytes[0].is_ascii_alphabetic()||&bytes[1..3]!=b":\\"||
       s[2..].contains([':', '*', '?','"','<','>','|']){return false}
    let root=[bytes[0] as u16,58,92,0];
    // SAFETY: root is an owned, NUL-terminated drive root.
    unsafe{GetDriveTypeW(root.as_ptr())==3}
}
#[cfg(windows)]
fn identity(path:&Path)->Option<String>{
    use std::os::windows::{io::AsRawHandle,fs::OpenOptionsExt};
    use windows_sys::Win32::Storage::FileSystem::*;
    let file=fs::OpenOptions::new().access_mode(FILE_READ_ATTRIBUTES)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS).open(path).ok()?;
    let mut info=BY_HANDLE_FILE_INFORMATION::default();
    // SAFETY: the handle is live and info is a writable struct for this call.
    if unsafe{GetFileInformationByHandle(file.as_raw_handle(),&mut info)}==0||
        info.dwFileAttributes&FILE_ATTRIBUTE_DIRECTORY==0{return None}
    let ino=((info.nFileIndexHigh as u64)<<32)|info.nFileIndexLow as u64;
    if ino==0{return None}
    Some(format!("{}:{ino}",info.dwVolumeSerialNumber))
}
#[cfg(windows)]
pub fn inspect(source:&str)->Option<Value>{
    let source=source.replace('/',r"\");
    if !fixed(Path::new(&source))||source.chars().any(char::is_control){return None}
    for part in source[3..].split('\\'){
        if part=="."||part==".."{continue}
        let base=part.split('.').next()?.to_ascii_lowercase();
        if part.ends_with(['.',' '])||matches!(base.as_str(),"con"|"prn"|"aux"|"nul")||
            base.strip_prefix("com").or_else(||base.strip_prefix("lpt"))
            .is_some_and(|v|!v.is_empty()&&"123456789¹²³".contains(v)&&v.chars().count()==1){return None}
    }
    let real=Path::new(&source).canonicalize().ok()?;
    let path=real.to_str()?.strip_prefix(r"\\?\")?;
    if !fixed(Path::new(path)){return None}
    let id=identity(&real)?;
    let root=identity(Path::new(&path[..3]))?;
    if root.split(':').next()!=id.split(':').next(){return None}
    Some(serde_json::json!({"source":source,"path":path,"key":path.to_lowercase(),"identity":id}))
}
#[cfg(unix)]
pub fn inspect(source:&str)->Option<Value>{
    use std::os::unix::fs::MetadataExt;
    if !Path::new(source).is_absolute()||source.chars().any(char::is_control){return None}
    let real=Path::new(source).canonicalize().ok()?;
    let m=fs::metadata(&real).ok()?;
    if !m.is_dir()||m.ino()==0{return None}
    let path=real.to_str()?;
    Some(serde_json::json!({"source":source,"path":path,"key":path,"identity":format!("{}:{}",m.dev(),m.ino())}))
}
pub fn current(binding:&Value)->Option<()>{
    let b=inspect(binding["source"].as_str()?)?;
    (b["key"]==binding["key"]&&b["identity"]==binding["identity"]&&b["path"]==binding["path"]).then_some(())
}

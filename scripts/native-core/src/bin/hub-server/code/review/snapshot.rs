use super::*;

#[derive(PartialEq)]
pub(super) struct Snapshot{
    pub kind:Kind,
    pub seal:String,
    pub text:String,
}

#[cfg(windows)]
pub(super) fn id(path:&Path)->Option<(u64,u64)>{
    use std::os::windows::fs::OpenOptionsExt;
    use windows_sys::Win32::Storage::FileSystem::*;
    let f=fs::OpenOptions::new().read(true).share_mode(3)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT).open(path).ok()?;
    identity(&f)
}
#[cfg(unix)]
pub(super) fn id(path:&Path)->Option<(u64,u64)>{
    use std::os::unix::fs::MetadataExt;
    let m=path.symlink_metadata().ok()?;
    Some((m.dev(),m.ino()))
}

pub(super) fn get(path:&Path)->Option<Snapshot>{
    use std::io::ErrorKind;
    let m=match path.symlink_metadata(){
        Ok(m)=>m,
        Err(e) if e.kind()==ErrorKind::NotFound=>return Some(Snapshot{
            kind:Kind::New,seal:String::new(),text:String::new()}),
        Err(_)=>return None
    };
    let (kind,text,stamp)=if m.is_symlink(){
        let target=fs::read_link(path).ok()?;
        (Kind::Link,String::new(),json!(["link",id(path)?,serde_json::to_value(m.modified().ok()?).ok()?,target.to_str()?]))
    }else if !crate::archive::file::plain(&m){return None}
    else if m.is_dir(){
        if fs::read_dir(path).ok()?.next().is_some(){return None}
        (Kind::Folder,String::new(),json!(["folder",id(path)?,serde_json::to_value(m.modified().ok()?).ok()?]))
    }else{
        let v=version::read(path)?;
        let key=json!(["text",v.identity,serde_json::to_value(v.modified).ok()?,digest(v.source.as_bytes())]);
        (Kind::Text,v.source,key)
    };
    Some(Snapshot{kind,text,seal:digest(stamp.to_string().as_bytes())})
}

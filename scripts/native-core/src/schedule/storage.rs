use super::V;
use std::{io::{self,Write},fs,path::Path};
use sha2::{Digest,Sha256};
#[path="../scheduler/store/schema.rs"] pub mod schema;
fn code(e:io::Error)->&'static str{
    match e.kind(){
        io::ErrorKind::NotFound=>"ENOENT",io::ErrorKind::AlreadyExists=>"EEXIST",
        io::ErrorKind::PermissionDenied=>"EACCES",_=>"SCHEDULE_IO_ERROR"
    }
}
pub fn digest(raw:&[u8])->String{Sha256::digest(raw).iter().map(|b|format!("{b:02x}")).collect()}
pub fn schedule_version(raw:&str)->Result<String,&'static str>{
    if !serde_json::from_str::<V>(raw).is_ok_and(|v|schema::valid(&v)){
        return Err("INVALID_SCHEDULE_STORE")
    }
    Ok(digest(raw.as_bytes()))
}
pub fn schedule_publish(file:String,raw:String,exclusive:bool,mkdir:bool,expected:Option<String>)->Result<String,&'static str>{
    let path=Path::new(&file);
    let dir=path.parent().filter(|p|!p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    let lock;
    let mut version=String::new();
    if mkdir{
        let mut builder=fs::DirBuilder::new();
        #[cfg(unix)] {use std::os::unix::fs::DirBuilderExt;builder.mode(0o700);}
        builder.recursive(true).create(dir).map_err(code)?;
    }
    if let Some(prev)=expected{
        version=schedule_version(&raw)?;
        let conflict=||"SCHEDULE_CONFLICT";
        #[cfg(windows)] {
            use std::os::windows::fs::OpenOptionsExt;
            use windows_sys::Win32::Storage::FileSystem::FILE_FLAG_DELETE_ON_CLOSE;
            lock=fs::OpenOptions::new().create_new(true).write(true)
                .custom_flags(FILE_FLAG_DELETE_ON_CLOSE).open(format!("{file}.lock"))
                .map_err(|e|if e.kind()==io::ErrorKind::AlreadyExists{conflict()}else{code(e)})?;
        }
        #[cfg(not(windows))] {lock=fs::File::open(dir).map_err(code)?;}
        lock.try_lock().map_err(|_|conflict())?;
        let actual=match fs::read(path){
            Ok(s)=>digest(&s),Err(e) if e.kind()==io::ErrorKind::NotFound=>String::new(),
            Err(e)=>return Err(code(e))
        };
        if actual!=prev{return Err(conflict())}
    }
    let mut tmp=tempfile::NamedTempFile::new_in(dir).map_err(code)?;
    tmp.write_all(raw.as_bytes()).map_err(code)?;
    tmp.as_file().sync_all().map_err(code)?;
    if exclusive{tmp.persist_noclobber(path)}else{tmp.persist(path)}.map_err(|e|code(e.error))?;
    Ok(version)
}

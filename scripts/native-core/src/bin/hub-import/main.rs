use std::{env,fs,io,path::{Component,Path},process::ExitCode};
mod portable;
mod local;
mod supplement;
#[path="../hub-server/user_data.rs"] mod user_data;
#[path="../../scheduler/store/schema.rs"] mod schema;
mod commit;
mod projects;
mod groups;
#[path="../../prefs.rs"] mod prefs;
#[allow(dead_code)]
#[path="../../layout.rs"] mod layout;

#[derive(Debug)]
enum Error { Invalid, Used, Empty }
impl From<io::Error> for Error {
    fn from(_:io::Error)->Self {Self::Invalid}
}
impl From<serde_json::Error> for Error {
    fn from(_:serde_json::Error)->Self {Self::Invalid}
}

fn plain(path:&Path)->Result<Option<fs::Metadata>,Error>{
    let m=match path.symlink_metadata(){
        Err(e) if e.kind()==io::ErrorKind::NotFound=>return Ok(None),
        other=>other?
    };
    #[cfg(windows)] {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return Err(Error::Invalid)}
    }
    if m.is_symlink(){return Err(Error::Invalid)}
    Ok(Some(m))
}

fn check(dir:&Path)->Result<(),Error>{
    if !dir.is_absolute()||dir.components().any(|c|c==Component::ParentDir){return Err(Error::Invalid)}
    for p in dir.ancestors(){
        if !plain(p)?.is_some_and(|m|m.is_dir()){return Err(Error::Invalid)}
    }
    if plain(&dir.join("data"))?.is_some_and(|m|!m.is_dir()){return Err(Error::Invalid)}
    Ok(())
}

fn import(source:&Path,target:&Path,local:bool)->Result<(),Error>{
    check(source)?;
    check(target)?;
    if source.canonicalize()?==target.canonicalize()?{return Err(Error::Invalid)}
    unused(target)?;
    let pending=match plain(&target.join(".import-pending"))?{
        Some(m) if m.is_dir()=>None,
        Some(_)=>return Err(Error::Used),
        None=>Some(portable::collect(source,target,local)?)
    };
    commit::run(source,target,pending,local)
}

fn unused(target:&Path)->Result<(),Error>{
    for file in [".token","terms-state.json","terms-state.sqlite3","terms-state.sqlite3.initialized"]{
        if plain(&target.join(file))?.is_some(){return Err(Error::Used)}
    }
    Ok(())
}

fn main()->ExitCode{
    let mut args=env::args_os().skip(1).peekable();
    if args.next_if(|s|s=="--supplement").is_some(){
        let (Some(keys),Some(src),None,Ok(dest))=(args.next(),args.next(),args.next(),env::current_dir()) else{return ExitCode::FAILURE};
        return match supplement::run(Path::new(&src),&dest,&keys.to_string_lossy()){
            Ok(())=>ExitCode::SUCCESS,
            Err(Error::Used)=>ExitCode::from(2),
            Err(_)=>ExitCode::FAILURE,
        }
    }
    let local=args.next_if(|s|s=="--local").is_some();
    let (Some(src),None,Ok(dest))=(args.next(),args.next(),env::current_dir()) else{return ExitCode::FAILURE};
    match import(Path::new(&src),&dest,local){
        Ok(())=>ExitCode::SUCCESS,
        Err(Error::Used)=>ExitCode::from(2),
        Err(Error::Empty)=>ExitCode::from(3),
        Err(Error::Invalid)=>ExitCode::FAILURE,
    }
}

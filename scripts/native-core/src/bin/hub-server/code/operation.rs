use super::*;
mod trash;
pub(super) use trash::reviewed as reviewed_trash;
fn absent(p:&Path)->Result<()>{
    if !files::directory(p.parent().ok_or_else(bad)?).map_err(|_|denied())?{return Err(missing())}
    match p.symlink_metadata(){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(()),
        _=>Err(fail(Code::CONFLICT,"대상 경로가 이미 있습니다."))
    }
}
fn move_item(from:&Path,to:&Path)->Result<()>{
    absent(to)?;
    let m=plain(from).ok_or_else(missing)?;
    if m.is_file()&&crate::archive::file::checked(from,m.len()).is_none(){return Err(denied())}
    move_checked(from,to)
}
fn move_link(from:&Path,to:&Path)->Result<()>{
    absent(to)?;
    if !from.symlink_metadata().is_ok_and(|m|m.is_symlink()){return Err(denied())}
    move_checked(from,to)
}
fn move_checked(from:&Path,to:&Path)->Result<()>{
    #[cfg(windows)]{
        use std::os::windows::ffi::OsStrExt;
        let wide=|p:&Path|p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
        let (a,b)=(wide(from),wide(to));
        if unsafe{windows_sys::Win32::Storage::FileSystem::MoveFileExW(a.as_ptr(),b.as_ptr(),0)}==0{return Err(io())}
    }
    #[cfg(not(windows))]
    fs::rename(from,to).map_err(|_|io())?;
    Ok(())
}
pub(super) fn run(r:&Root,f:&File,q:&V)->Result<V>{
    let id=text(&q["id"]);
    match text(&q["action"]){
        "file"=>{absent(&f.full)?;files::create(&f.full,&[]).map_err(|_|io())?;}
        "folder"=>{absent(&f.full)?;fs::create_dir(&f.full).map_err(|_|io())?;}
        "rename"=>{
            let next=r.file(text(&q["destination"]))?;
            move_item(&f.full,&next.full)?;
            return Ok(json!({"ok":true,"path":next.rel}))
        }
        "trash"=>return trash::put(r,f),
        "undo-create"=>return review::undo_created(r,f,q),
        "untrash"=>trash::take(r,f,id)?,
        "restore"=>return write::save(r,f,q,&history::version(r,f,id)?),
        _=>return Err(bad())
    }
    Ok(json!({"ok":true,"path":f.rel}))
}

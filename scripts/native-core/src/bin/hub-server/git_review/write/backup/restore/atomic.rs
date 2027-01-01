use super::*;
use std::fs;

pub(super) fn apply(idx:&Index,tree:&str,name:&str,original:&str,status:&str)->Result<usize>{
    let dest=Path::new(idx.dir).join(name);
    let verify=||{
        inspect(idx.dir,name,status=="A")?;
        if status!="A"&&idx.run(&["hash-object","--",name])?.trim()!=original{return Err(CHANGED)}
        Ok(())
    };
    verify()?;
    if status=="D"{
        fs::remove_file(dest).map_err(|_|FAILED)?;
        return Ok(1)
    }

    // Stage under the destination parent to stay on its volume and inherit its access restrictions.
    if status=="A"{
        let mut dir=Path::new(idx.dir).to_owned();
        for part in Path::new(name).parent().ok_or(DENIED)?.components(){
            dir.push(part);
            files::ensure(&dir).map_err(|_|DENIED)?;
        }
    }
    let parent=dest.parent().ok_or(DENIED)?;
    let scratch=tempfile::Builder::new().prefix(".hub-restore-").tempdir_in(parent).map_err(|_|FAILED)?;
    let prefix=scratch.path().to_str().ok_or(DENIED)?.replace('\\',"/");
    idx.run(&["read-tree",tree])?;
    idx.run(&["checkout-index",&format!("--prefix={prefix}/"),"--",name])?;
    let source=scratch.path().join(name);
    if !crate::history::files::plain(&source).is_some_and(|m|m.is_file()){return Err(FAILED)}
    verify()?;
    if status=="A"{
        fs::hard_link(&source,&dest).map_err(|_|COLLISION)?;
    }else{
        #[cfg(windows)]
        replace(&source,&dest)?;
        #[cfg(not(windows))]
        fs::rename(source,dest).map_err(|_|FAILED)?;
    }
    Ok(0)
}

#[cfg(windows)]
fn replace(source:&Path,dest:&Path)->Result<()>{
    use std::{os::windows::ffi::OsStrExt,ptr::null};
    use windows_sys::Win32::Storage::FileSystem::ReplaceFileW;
    let wide=|p:&Path|p.as_os_str().encode_wide().chain([0]).collect::<Vec<_>>();
    let (src,dst)=(wide(source),wide(dest));
    // Merge the existing DACL and fail on merge errors. Both buffers outlive this call.
    if unsafe{ReplaceFileW(dst.as_ptr(),src.as_ptr(),null(),0,null(),null())}==0{return Err(FAILED)}
    Ok(())
}

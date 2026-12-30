use super::*;
use std::io::Read;

pub(super) fn check(value:&str,identity:&mut Vec<String>,guards:&mut Vec<fs::File>,script:bool)->R<PathBuf>{
    let path=files::absolute(value).map_err(|_|confirm::DENIED)?;
    if !files::directory(path.parent().ok_or(BAD)?).unwrap_or(false){return Err(confirm::DENIED)}
    if cfg!(windows)&&!script&& !path.extension().is_some_and(|e|e.eq_ignore_ascii_case("exe")){
        return Err(confirm::DENIED)
    }
    let m=crate::history::files::plain(&path).filter(|m|m.is_file()).ok_or(confirm::DENIED)?;
    if m.len()==0||m.len()>if script{16*1024*1024}else{256*1024*1024}{return Err(BAD)}
    let mut options=fs::OpenOptions::new();
    options.read(true);
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(windows_sys::Win32::Storage::FileSystem::FILE_SHARE_READ);
    }
    let mut f=options.open(&path).map_err(|_|confirm::DENIED)?;
    let meta=f.metadata().map_err(|_|IO)?;
    if meta.len()!=m.len()||meta.modified().ok()!=m.modified().ok(){return Err(STALE)}
    let mut hash=Sha256::new();
    let mut buf=vec![0u8;128*1024];
    let mut bytes=0u64;
    loop{
        let n=f.read(&mut buf).map_err(|_|IO)?;
        if n==0{break}
        bytes+=n as u64;
        if bytes>m.len(){return Err(STALE)}
        hash.update(&buf[..n]);
    }
    if bytes!=m.len(){return Err(STALE)}
    identity.push(crate::hex(&hash.finalize()));
    guards.push(f);
    Ok(path)
}

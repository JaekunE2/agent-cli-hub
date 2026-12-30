use super::*;
use std::io::Write;
pub(super) fn append(dir:&Path,e:&V)->Result<()>{
    if !dir.ends_with("data/hooks"){return Err(INVALID)}
    files::ensure(dir.parent().ok_or(INVALID)?).map_err(|_|IO)?;
    files::ensure(dir).or_else(|_|files::directory(dir).and_then(|d|if d{Ok(())}else{Err(String::new())})).map_err(|_|IO)?;
    let sid=text(&e["sessionId"]);
    let key=if sid.is_empty(){format!("term-{}",text(&e["termId"]))}else{format!("sid-{sid}")};
    let file=dir.join(format!("{key}.jsonl"));
    if let Ok(meta)=file.symlink_metadata(){
        if !meta.is_file()||!crate::archive::file::plain(&meta){return Err(IO)}
    }
    let mut opts=std::fs::OpenOptions::new();
    opts.create(true).append(true);
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        opts.custom_flags(windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT);
    }
    #[cfg(unix)]{
        use std::os::unix::fs::OpenOptionsExt;
        opts.mode(0o600);
    }
    let mut f=opts.open(&file).map_err(|_|IO)?;
    let meta=f.metadata().map_err(|_|IO)?;
    if !meta.is_file()||!crate::archive::file::single(&f)||meta.len()>16*1024*1024{return Err(IO)}
    let mut line=serde_json::to_vec(e).map_err(|_|IO)?;
    line.push(b'\n');
    f.write_all(&line).map_err(|_|IO)
}

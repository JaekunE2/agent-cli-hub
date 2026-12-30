use super::*;
fn plain(p:&Path,dir:bool)->bool{
    let Ok(m)=fs::symlink_metadata(p)else{return false};
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return false}
    }
    if dir{m.is_dir()}else{m.is_file()}
}
pub(super) fn root()->Result<PathBuf>{
    let path=PathBuf::from(env::var_os("LOCALAPPDATA").ok_or(IO)?);
    if !path.is_absolute(){return Err(IO)}
    Ok(path.join("AgentCliHub/Converters/47c7a5e3-24202e24"))
}
pub(super) fn installed(p:&Path)->bool{
    p.is_absolute()&&plain(p,false)&&p.ancestors().skip(1).all(|a|plain(a,true))
}
pub(super) fn exe()->Result<PathBuf>{
    let file=root()?.join("engine/filee-cli.exe");
    installed(&file).then_some(file).ok_or(FAIL)
}
pub(super) fn valid(ext:&str)->bool{
    let part=|s:&str,n|!s.is_empty()&&s.len()<=n&&s.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||b"_+-".contains(&c));
    let (first,last)=ext.split_once('.').map_or((ext,None),|(a,b)|(a,Some(b)));
    part(first,20)&&last.is_none_or(|s|part(s,10))
}
pub(super) fn read_output(path:&Path,limit:usize)->Result<Vec<u8>>{
    if !installed(path){return Err(BAD)}
    let mut opt=fs::OpenOptions::new();
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        opt.custom_flags(0x00200000);
    }
    let file=opt.read(true).open(path).map_err(|_|IO)?;
    let size=file.metadata().map_err(|_|IO)?.len();
    if size>limit as u64{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    let mut raw=Vec::with_capacity(size as usize);
    file.take(size+1).read_to_end(&mut raw).map_err(|_|IO)?;
    if raw.len() as u64!=size{return Err(IO)}
    Ok(raw)
}
pub(super) fn output(dst:&Path,raw:&[u8])->Result<()>{
    let parent=dst.parent().ok_or(BAD)?;
    if !parent.ancestors().all(|p|plain(p,true)){return Err(BAD)}
    let mut tmp=tempfile::NamedTempFile::new_in(parent).map_err(|_|IO)?;
    tmp.write_all(raw).and_then(|_|tmp.as_file().sync_all()).map_err(|_|IO)?;
    tmp.persist_noclobber(dst).map_err(|e|if e.error.kind()==std::io::ErrorKind::AlreadyExists{StatusCode::CONFLICT}else{IO})?;
    Ok(())
}

use super::*;
use std::{fs,io::Read};
fn regular(path:&Path,is_dir:bool)->bool{
    let Ok(m)=fs::symlink_metadata(path) else{return false};
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return false}
    }
    if is_dir{m.is_dir()}else{m.is_file()}
}
pub fn file(root:&Path,raw:&str)->Option<PathBuf>{
    if raw.len()>2048||!root.is_absolute()||!root.ancestors().all(|p|regular(p,true)){return None}
    let mut p=root.to_owned();
    let raw=raw.strip_prefix('/')?;
    for part in raw.trim_end_matches('/').split('/').filter(|_|!raw.is_empty()){
        let name=percent_encoding::percent_decode_str(part).decode_utf8().ok()?;
        if name.is_empty()||name.starts_with('.')||name.ends_with(['.',' '])||
            name.contains(['/', '\\',':','*','?','<','>','"','|'])||name.chars().any(char::is_control)||
            !regular(&p,true){return None}
        p.push(name.as_ref());
    }
    if raw.is_empty()||raw.ends_with('/')||regular(&p,true){
        if !regular(&p,true){return None}
        p.push("index.html");
    }
    regular(&p,false).then_some(p)
}
pub fn read(root:&Path,raw:&str)->Option<(&'static str,Vec<u8>)>{
    const MAX:u64=134217728;
    let path=file(root,raw)?;
    let ty=mime(path.extension()?.to_str()?)?;
    let mut opt=fs::OpenOptions::new();
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        opt.custom_flags(0x00200000);
    }
    let input=opt.read(true).open(path).ok()?;
    if input.metadata().ok()?.len()>MAX{return None}
    let mut out=vec![];
    input.take(MAX+1).read_to_end(&mut out).ok()?;
    (out.len()<=MAX as usize).then_some((ty,out))
}
include!("mime.rs");

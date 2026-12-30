use super::*;
use crate::library::files;
use std::{io::{self,Write},path::{Path,PathBuf}};

fn safe(name:&str)->String{
    let mut units=0;
    let mut chars=vec![];
    for c in name.chars().rev(){
        units+=c.len_utf16();
        if units>120{break}
        chars.push(if c.is_control()||r#"<>:"/\|?*"#.contains(c){'_'}else{c});
    }
    let full=chars.iter().rev().collect::<String>();
    let s=full.trim_end_matches([' ','.']);
    if s.is_empty(){"file".into()}else{s.into()}
}
fn directory(p:&Path)->io::Result<()>{
    if files::ensure(p).is_ok()||files::directory(p).unwrap_or(false){return Ok(())}
    Err(io::ErrorKind::PermissionDenied.into())
}
pub(super) fn stream(name:String,mut rx:mpsc::Receiver<Option<Bytes>>)->io::Result<PathBuf>{
    let now=crate::local_time::now().ok_or(io::ErrorKind::InvalidData)?;
    let root=std::env::current_dir()?.join("uploads");
    directory(&root)?;
    let folder=root.join(now.format("%Y%m%d").to_string());
    directory(&folder)?;
    let mut temp=tempfile::NamedTempFile::new_in(&folder)?;
    while let Some(chunk)=rx.blocking_recv().ok_or(io::ErrorKind::UnexpectedEof)?{
        temp.write_all(&chunk)?;
    }
    temp.as_file().sync_all()?;
    let base=format!("{}_{}",now.format("%H%M%S"),safe(&name));
    let (stem,ext)=base.rfind('.').map(|i|base.split_at(i)).unwrap_or((&base,""));
    if !files::directory(&folder).unwrap_or(false){return Err(io::ErrorKind::PermissionDenied.into())}
    for i in 1..=10000{
        let file=if i==1{folder.join(&base)}else{folder.join(format!("{stem}_{i}{ext}"))};
        match temp.persist_noclobber(&file){
            Ok(_)=>return Ok(file),
            Err(e) if e.error.kind()==io::ErrorKind::AlreadyExists=>temp=e.file,
            Err(e)=>return Err(e.error)
        }
    }
    Err(io::ErrorKind::AlreadyExists.into())
}

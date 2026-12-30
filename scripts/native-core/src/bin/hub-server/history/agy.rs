use super::{Source,files,parse::Info,V,json};
use crate::library::files as local;
mod summary;
pub(in crate::history) use summary::children;
mod folders;

pub(super) fn user(raw:&str)->&str{
    let body=raw.split_once("<USER_REQUEST>").map_or(raw,|(_,s)|s);
    body.split("</USER_REQUEST>").next().unwrap_or_default()
        .split("<ADDITIONAL_METADATA>").next().unwrap_or_default()
        .split("<USER_SETTINGS_CHANGE>").next().unwrap_or_default().trim()
}

// A read must not take a write-excluding archive lock on the live CLI log or DB.
pub(super) fn live(path:&std::path::Path)->Option<std::fs::File>{
    if !files::plain(path)?.is_file(){return None}
    let mut options=std::fs::OpenOptions::new();
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        options.custom_flags(windows_sys::Win32::Storage::FileSystem::FILE_FLAG_OPEN_REPARSE_POINT);
    }
    let handle=options.read(true).open(path).ok()?;
    crate::archive::file::single(&handle).then_some(handle)
}

// Only a matching CLI store can be resumed. IDE transcripts remain readable.
pub(crate) fn cli(sid:&str)->Option<()>{
    if !files::valid(sid){return None}
    let home=std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")).ok()?;
    let root=local::absolute(&home).ok()?.join(".gemini/antigravity-cli/conversations");
    if !local::directory(&root).ok()?{return None}
    for ext in ["db","pb"]{
        let path=root.join(format!("{sid}.{ext}"));
        if live(&path).and_then(|f|f.metadata().ok()).is_some_and(|m|m.len()>0){return Some(())}
    }
    None
}

pub(super) fn enrich(src:&Source,info:&mut Info){
    if src.agent!="agy"{return}
    info.ide_only=cli(&src.id).is_none();
    let Some(row)=summary::get(src)else{return};
    if info.title.is_empty(){info.title=row.title}
    if row.dirs.len()==1{info.cwd=row.dirs[0].clone()}
    else{info.observed_dirs=row.dirs}
}

pub(super) fn describe(v:&mut V,info:&Info,remote:bool){
    if info.ide_only{v["ideOnly"]=true.into()}
    if !remote&&!info.observed_dirs.is_empty(){v["observedDirs"]=json!(info.observed_dirs)}
}

use super::*;
use crate::{code::review::identity,library::files};
use std::{fs::{File,OpenOptions},time::SystemTime};

fn executable(p:&Path)->bool{
    let Some(file)=p.file_name().and_then(|s|s.to_str()) else{return false};
    let name=file.to_ascii_lowercase();
    let base=name.strip_suffix(".exe").unwrap_or(&name);
    if cfg!(windows)&&!name.ends_with(".exe"){return false}
    !matches!(base,"cmd"|"sh"|"bash"|"zsh"|"fish"|"pwsh"|"powershell"|"powershell_ise"|
        "wscript"|"cscript"|"mshta"|"rundll32"|"taskkill"|"tskill"|"shutdown"|"wsl"|
        "chatgpt"|"codex"|"agent-cli-hub"|"ptyhost"|"hub-server")
}

pub(super) fn resolve(name:&str)->Option<PathBuf>{
    if name.len()>1024||name.trim()!=name||name.is_empty(){return None}
    if Path::new(name).is_absolute(){
        let p=files::absolute(name).ok()?;
        return executable(&p).then_some(p)
    }
    if !name.bytes().all(|b|b.is_ascii_alphanumeric()||b"._-+".contains(&b)){return None}
    let mut key=PathBuf::from(name);
    if cfg!(windows)&&key.extension().is_none(){key.set_extension("exe");}
    if !executable(&key){return None}
    std::env::split_paths(&std::env::var_os("PATH")?).filter(|p|p.is_absolute())
        .map(|p|p.join(&key)).find(|p|p.is_file())
}

#[derive(PartialEq)]
pub(super) struct Proof{
    cwd:(u64,u64),
    exe:(u64,u64),
    modified:SystemTime,
    len:u64,
}

pub(super) fn proof(cwd:&Path,exe:&Path)->Option<(Proof,File,File)>{
    if !files::directory(cwd).ok()?||!files::directory(exe.parent()?).ok()?{return None}
    let mut opts=OpenOptions::new();
    #[cfg(windows)]{
        use std::os::windows::fs::OpenOptionsExt;
        use windows_sys::Win32::Storage::FileSystem::*;
        opts.custom_flags(FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT).share_mode(3);
    }
    let folder=opts.read(true).open(cwd).ok()?;
    let m=folder.metadata().ok()?;
    if !m.is_dir()||!crate::archive::file::plain(&m){return None}
    let len=exe.symlink_metadata().ok()?.len();
    let app=crate::archive::file::checked(exe,len)?;
    let modified=app.metadata().ok()?.modified().ok()?;
    let version=Proof{cwd:identity(&folder)?,exe:identity(&app)?,modified,len};
    Some((version,folder,app))
}

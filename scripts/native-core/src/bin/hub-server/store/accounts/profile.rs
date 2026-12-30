use crate::library::files;
use std::{env,fs,path::{Path,PathBuf}};
mod config;
#[cfg(test)]mod tests;
const SHARED_DIRS:&[&str]=&["plugins","skills","prompts","memories","computer-use","code-review-plugin","packages"];
fn core(account:&Path)->Option<PathBuf>{
    let home=env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).map(PathBuf::from)?;
    let main=home.join(".codex");
    if account.parent()?!=home.join(".codex-accounts")||
        account.file_name()?.to_str()?.starts_with('.')||!files::directory(account).ok()?||
        !files::directory(&main).ok()?{return None}
    Some(main)
}
// Only an existing, registered secondary profile pointing at this user's primary session tree is shared.
pub(crate) fn shared(account:&Path)->Option<PathBuf>{
    let main=core(account)?;
    let sessions=main.join("sessions");
    let selected=account.join("sessions");
    if !files::directory(&sessions).ok()?{return None}
    let dst=fs::read_link(&selected).ok()?;
    let canonical=fs::canonicalize(&sessions).ok()?;
    if dst!=sessions&&dst!=canonical{return None}
    (fs::canonicalize(selected).ok()?==canonical).then_some(main)
}
#[cfg(windows)]
fn link_dir(src:&Path,dst:&Path){
    use std::{os::windows::process::CommandExt,process::{Command,Stdio}};
    if !src.is_dir()||dst.symlink_metadata().is_ok(){return}
    let (Some(s),Some(d))=(src.to_str(),dst.to_str())else{return};
    if [s,d].iter().any(|p|p.contains(['%','"','\r','\n','&','|','<','>','^','!'])){return}
    let _=Command::new("cmd")
        .args(["/C","mklink","/J"])
        .arg(dst)
        .arg(src)
        .creation_flags(0x0800_0000)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}
#[cfg(unix)]
fn link_dir(src:&Path,dst:&Path){
    if !src.is_dir()||dst.symlink_metadata().is_ok(){return}
    let _=std::os::unix::fs::symlink(src,dst);
}
#[cfg(not(any(windows,unix)))]
fn link_dir(_src:&Path,_dst:&Path){}
pub(super) fn prepare(account:&Path){
    let Some(main)=shared(account)else{return};
    for dir in SHARED_DIRS{
        let src=main.join(dir);
        let dst=account.join(dir);
        if files::directory(&src).is_ok_and(|ok|ok)&&dst.symlink_metadata().is_err()&&shared(account).as_ref()==Some(&main){
            link_dir(&src,&dst);
        }
    }
    for file in ["config.toml","AGENTS.md"]{
        let dst=account.join(file);
        let Some(data)=files::read(&main.join(file),2*1024*1024).ok().flatten()else{continue};
        let Ok(Some(old))=files::read(&dst,2*1024*1024)else{
            if shared(account).as_ref()==Some(&main){let _=files::create(&dst,&data);}
            continue
        };
        if old==data{continue}
        let next=if file=="config.toml"{
            let (Ok(main),Ok(old))=(std::str::from_utf8(&data),std::str::from_utf8(&old))else{continue};
            if toml::from_str::<serde_json::Value>(main).is_err(){continue}
            config::merge(main,old).into_bytes()
        }else{data};
        if next!=old&&shared(account).as_ref()==Some(&main){let _=files::edit(&dst,&next,&old);}
    }
}

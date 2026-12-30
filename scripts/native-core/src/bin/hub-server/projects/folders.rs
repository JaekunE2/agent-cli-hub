use super::{Params,Reply};
use axum::{extract::Query,http::{HeaderMap,StatusCode},Json};
use serde_json::{json,Value as V};
use crate::library::files;
use std::path::{Path,PathBuf};
mod browse;
mod quick;
mod picker;

type Result<T>=std::result::Result<T,&'static str>;
const INVALID:&str="로컬 폴더 경로를 확인하세요.";
fn path(raw:&str)->Result<PathBuf>{
    let s=raw.trim();
    if s.len()>4096{return Err(INVALID)}
    files::absolute(s).map_err(|_|INVALID)
}
fn workspace()->Result<PathBuf>{
    std::env::current_dir().ok().and_then(|p|p.parent().map(Path::to_owned)).ok_or(INVALID)
}
async fn run(h:HeaderMap,action:impl FnOnce()->Result<V>+Send+'static)->Reply{
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);
    if !crate::sessions::local(&h){
        return (StatusCode::FORBIDDEN,Json(json!({"error":"로컬에서만 폴더를 선택할 수 있습니다."})))
    }
    if let Ok(permit)=LIMIT.try_acquire(){
        match tokio::task::spawn_blocking(move||{let _permit=permit;action()}).await{
            Ok(Ok(body))=>return (StatusCode::OK,Json(body)),
            Ok(Err(error))=>return (StatusCode::BAD_REQUEST,Json(json!({"error":error}))),
            Err(_)=>{}
        }
    }
    (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"잠시 후 다시 시도하세요."})))
}
pub async fn list(h:HeaderMap,Query(q):Query<Params>)->Reply{
    run(h,move||browse::list(q.get("path").map_or("",String::as_str))).await
}
pub async fn create(h:HeaderMap,Json(b):Json<V>)->Reply{
    run(h,move||{
        let parent=path(b["parent"].as_str().ok_or(INVALID)?)?;
        let name=b["name"].as_str().ok_or(INVALID)?;
        if !super::refs::valid_filename(name)||files::directory(&parent)!=Ok(true){
            return Err("상위 폴더와 새 폴더 이름을 확인하세요.")
        }
        let target=parent.join(name);
        files::ensure(&target).map_err(|_|"폴더를 생성하지 못했습니다.")?;
        Ok(json!({"ok":true,"path":target}))
    }).await
}
pub async fn pick(h:HeaderMap,Json(b):Json<V>)->Reply{
    run(h,move||picker::select(b["path"].as_str().unwrap_or(""),b["fallbackDir"].as_str(),b["title"].as_str())).await
}
const NOT_FOUND:&str="열 폴더를 찾을 수 없습니다.";
#[cfg(windows)]
fn launch_explorer(target:&Path,is_file:bool)->std::io::Result<()>{
    use std::os::windows::process::CommandExt;
    use std::process::{Command,Stdio};
    let args=if is_file{vec![format!("/select,{}",target.display())]}else{vec![target.display().to_string()]};
    Command::new("explorer.exe").args(args).creation_flags(0x0800_0000)
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_|())
}
#[cfg(target_os="macos")]
fn launch_explorer(target:&Path,is_file:bool)->std::io::Result<()>{
    use std::process::{Command,Stdio};
    let mut cmd=Command::new("open");
    if is_file{cmd.arg("-R");}
    cmd.arg(target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_|())
}
#[cfg(not(any(windows,target_os="macos")))]
fn launch_explorer(target:&Path,is_file:bool)->std::io::Result<()>{
    use std::process::{Command,Stdio};
    let open_target=if is_file{target.parent().unwrap_or(target)}else{target};
    Command::new("xdg-open").arg(open_target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().map(|_|())
}
fn open_dir_sync(raw:&str,dry:bool)->std::result::Result<PathBuf,(StatusCode,&'static str)>{
    if raw.is_empty()||raw.len()>4096{return Err((StatusCode::NOT_FOUND,NOT_FOUND))}
    let raw_path=PathBuf::from(raw);
    if !raw_path.is_absolute(){return Err((StatusCode::NOT_FOUND,NOT_FOUND))}
    let target=files::absolute(raw).map_err(|_|(StatusCode::NOT_FOUND,NOT_FOUND))?;
    let meta=std::fs::symlink_metadata(&target).map_err(|_|(StatusCode::NOT_FOUND,NOT_FOUND))?;
    let is_file=meta.is_file();
    if !meta.is_dir()&&!is_file{return Err((StatusCode::NOT_FOUND,NOT_FOUND))}
    if !dry{launch_explorer(&target,is_file).map_err(|_|(StatusCode::INTERNAL_SERVER_ERROR,"폴더를 열지 못했습니다."))?;}
    Ok(target)
}
pub async fn open_dir(h:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&h){
        return (StatusCode::FORBIDDEN,Json(json!({"error":"로컬에서만 폴더를 열 수 있습니다."})))
    }
    let raw=b["path"].as_str().unwrap_or("").trim().to_owned();
    let dry=b["dryRun"]==true||std::env::var_os("HUB_FS_OPEN_DRYRUN").is_some_and(|v|v=="1");
    match tokio::task::spawn_blocking(move||open_dir_sync(&raw,dry)).await{
        Ok(Ok(target))=>(StatusCode::OK,Json(json!({"ok":true,"path":target}))),
        Ok(Err((code,msg)))=>(code,Json(json!({"error":msg}))),
        Err(_)=>(StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"잠시 후 다시 시도하세요."}))),
    }
}

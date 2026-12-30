use super::*;
use std::{env,process::{Command,Stdio},time::Duration};
mod discover;
mod download;
mod query;
fn config()->Result<PathBuf>{Ok(history::data()?.join("workspace-search.json"))}
fn exe(p:&Path,name:&str)->bool{
    p.file_name().is_some_and(|n|n.eq_ignore_ascii_case(name))&&
    files::absolute(&p.to_string_lossy()).is_ok()&&
    p.parent().is_some_and(|dir|files::directory(dir).unwrap_or(false))&&
    plain(p).is_some_and(|m|m.is_file()&&m.len()>0)
}
fn saved()->Option<PathBuf>{
    let raw=files::read(&config().ok()?,65536).ok()??;
    let v:V=serde_json::from_slice(&raw).ok()?;
    let p=PathBuf::from(text(&v["executable"]));
    exe(&p,"es.exe").then_some(p)
}
fn command(p:&Path)->Command{
    let mut cmd=Command::new(p);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.stdin(Stdio::null()).stderr(Stdio::null());
    cmd
}
pub(super) fn files(r:&Root,s:&str)->Option<V>{query::find(r,s)}
pub(super) async fn settings(q:V,post:bool)->Result<Response>{
    static SAVE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
    let _guard=SAVE.lock().await;
    if post&&q["action"]=="download"{
        let running=tokio::task::spawn_blocking(discover::running).await.ok().flatten();
        if running!=Some(true){return Err(fail(Code::CONFLICT,"Everything을 먼저 실행하세요."))}
        let candidate=download::fetch().await?;
        return Ok(Json(json!({"ok":true,"candidate":candidate})).into_response())
    }
    let value=tokio::task::spawn_blocking(move||{
        if post{query::save(q["executable"].as_str().ok_or_else(bad)?)?}
        let mut result=json!({"ok":true,"executable":saved().unwrap_or_default()});
        if !post&&q["discover"]=="1"{discover::add(&mut result)}
        Ok(Json(result).into_response())
    }).await.map_err(|_|io())?;
    value
}

use super::*;
use crate::library::files;
use std::{process::Command,os::windows::process::CommandExt};
use std::{path::Path,process::Stdio};
fn binary(file:&str)->Result<PathBuf>{
    let p=files::absolute(file).map_err(|_|BAD)?;
    let parent=p.parent().ok_or(BAD)?;
    if !files::directory(parent).map_err(|_|BAD)?||!crate::history::files::plain(&p).is_some_and(|m|m.is_file()){return Err(BAD)}
    Ok(p)
}
fn system(name:&str)->Result<PathBuf>{
    let dir=std::env::var_os("SystemRoot").ok_or(BAD)?;
    binary(&Path::new(&dir).join("System32").join(name).to_string_lossy())
}
fn quiet(p:&Path)->Command{
    let mut cmd=Command::new(p);
    cmd.creation_flags(0x08000000).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    cmd
}

pub(super) async fn map(letter:&str,unc:&str)->Result<()>{
    let exe=task(||system("net.exe")).await?;
    let mut cmd=quiet(&exe);
    cmd.args(["use",letter,unc,"/persistent:yes"]);
    let work=spawn_blocking(move||{
        static MAP:Mutex<()>=Mutex::new(());
        let _guard=MAP.try_lock().map_err(|_|CONFLICT)?;
        cmd.status().map_err(|_|DOWN)
    });
    let status=tokio::time::timeout(Duration::from_secs(30),work).await.map_err(|_|DOWN)?.map_err(|_|DOWN)??;
    if status.success(){Ok(())}else{Err(DOWN)}
}
pub(super) async fn start(file:&'static str)->Result<()>{
    let mut cmd=task(move||{
        let path=binary(file)?;
        let ext=path.extension().and_then(|s|s.to_str()).ok_or(BAD)?;
        if ext.eq_ignore_ascii_case("vbs"){
            let mut cmd=quiet(&system("wscript.exe")?);
            cmd.args(["//B","//Nologo"]).arg(&path);
            Ok(cmd)
        }else if ext.eq_ignore_ascii_case("exe"){Ok(quiet(&path))}
        else{Err(BAD)}
    }).await?;
    task(move||cmd.spawn().map(|_|()).map_err(|_|DOWN)).await
}

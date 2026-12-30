use super::*;
use std::{env,process::Stdio};
mod environment;
#[cfg(windows)]
fn shell(raw:&str)->Result<Command,Fail>{
    use std::os::windows::process::CommandExt;
    let system=env::var_os("SystemRoot").ok_or_else(unavailable)?;
    let exe=Path::new(&system).join("System32").join("cmd.exe");
    if !exe.is_absolute()||raw.encode_utf16().count()>8000{return Err(bad("앱 명령의 길이와 경로를 확인하세요."))}
    let mut cmd=Command::new(exe);
    cmd.creation_flags(0x08000000).args(["/d","/s","/v:off","/c"]).raw_arg(format!("\"{raw}\""));
    Ok(cmd)
}
#[cfg(not(windows))]
fn shell(raw:&str)->Result<Command,Fail>{
    let mut cmd=Command::new("/bin/sh");
    cmd.args(["-c",raw]);
    Ok(cmd)
}
pub(super) fn build(app:&mut V,action:&V,vars:&V,settings:V)->Result<Command,Fail>{
    let cwd=crate::library::files::absolute(text(&app["cwd"])).map_err(|_|bad("앱 작업 폴더가 필요합니다."))?;
    if !crate::library::files::directory(&cwd).unwrap_or(false){return Err(bad("작업 폴더를 확인하세요."))}
    for (key,value) in vars.as_object().ok_or_else(invalid)?{
        let name=format!("%APP_PARAM_{}%",key.to_ascii_uppercase().replace(['.','-'],"_"));
        if text(&action["cmd"]).to_ascii_uppercase().contains(&name)&&
            text(value).contains(['\r','\n','&','|','<','>','^','"','(',')','!','%']){
            return Err(bad("셸에서 확장하는 매개변수에는 제어 문자나 명령 기호를 사용할 수 없습니다."))
        }
    }
    let raw=params::expand(text(&action["cmd"]),vars,true)?;
    if raw.trim().is_empty()||raw.contains(['\n','\r']){return Err(bad("저장된 앱 명령을 확인하세요."))}
    let mut cmd=shell(&raw)?;
    cmd.current_dir(&cwd).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let binding=accounts::bind(app,action,&settings)?;
    environment::apply(&mut cmd,&cwd,app,settings,vars)?;
    if let Some(binding)=binding{binding.apply(&mut cmd)}
    Ok(cmd)
}

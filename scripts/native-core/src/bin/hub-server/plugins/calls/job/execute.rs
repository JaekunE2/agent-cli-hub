use super::*;
use std::process::{Command,Stdio};
mod custom;
pub(super) use custom::run as custom;

fn program(path:&FsPath)->Result<()>{
    if !paths::exists(path.parent().ok_or(BAD)?)?||!
        crate::history::files::plain(path).is_some_and(|m|m.is_file()){return Err(BAD)}
    if cfg!(windows)&&!path.extension().is_some_and(|e|e.eq_ignore_ascii_case("exe")){return Err(BAD)}
    Ok(())
}
fn ccd()->Result<PathBuf>{
    Ok(std::env::current_exe().map_err(|_|IO)?.with_file_name(if cfg!(windows){"ccd.exe"}else{"ccd"}))
}
fn checked(command:&FsPath)->Result<Command>{
    program(command)?;
    let mut c=Command::new(command);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x08000000);
    }
    c.env("PYTHONIOENCODING","utf-8").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    Ok(c)
}
const FAIL:Failure=(Code::SERVICE_UNAVAILABLE,"처리 도구의 실행 환경을 확인하세요.");
pub(super) fn run(args:Vec<String>,data:Option<String>)->Result<String>{
    use std::io::{Read,Write,Seek};
    let mut cmd=checked(&ccd()?)?;
    let cwd=std::env::current_dir().map_err(|_|IO)?;
    cmd.env("HUB_DIR",&cwd).args(args);
    if let Some(s)=data{
        let tmp=tempfile::tempdir().map_err(|_|IO)?;
        cmd.current_dir(tmp.path()).env_remove("CCD_TOKEN").env_remove("HUB_TOKEN");
        let s=crate::redaction::clean(&s,&std::env::var("CCD_TOKEN").unwrap_or_default());
        let mut input=tempfile::tempfile().map_err(|_|IO)?;
        input.write_all(s.as_bytes()).map_err(|_|IO)?;
        input.rewind().map_err(|_|IO)?;
        let mut out=tempfile::tempfile().map_err(|_|IO)?;
        cmd.stdin(input).stdout(out.try_clone().map_err(|_|IO)?);
        if !cmd.status().map_err(|_|FAIL)?.success(){return Err(FAIL)}
        out.rewind().map_err(|_|IO)?;
        let mut reply=String::new();
        out.take(512001).read_to_string(&mut reply).map_err(|_|IO)?;
        if reply.trim().is_empty()||reply.len()>512000{return Err(FAIL)}
        Ok(reply)
    }else{
        if !cmd.status().map_err(|_|FAIL)?.success(){return Err(FAIL)}
        Ok(String::new())
    }
}
pub(super) fn python(s:&V)->Result<PathBuf>{
    let path=match text(&s["python"]){
        "python"|"python3"|""=>PathBuf::from(text(&crate::remote::debug_python())),
        other=>files::absolute(other).map_err(|_|BAD)?
    };
    program(&path)?;
    Ok(path)
}

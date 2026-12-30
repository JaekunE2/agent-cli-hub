use super::*;
use std::{env,io::{Read,Write},process::{Command,Stdio},time::{Instant,Duration}};
pub(super) mod python;
pub(crate) use python::debug as debug_python;
pub(super) mod run;
mod stream;
pub(super) use stream::send;
const OFFLINE:Error=(Code::BAD_GATEWAY,"SSH 주소, known_hosts 등록 및 인증 정보를 확인하세요.");
pub(super) fn quote(value:&str)->String{format!("'{}'",value.replace('\'',"'\\''"))}
pub(super) fn path(s:&str)->String{
    if matches!(s,""|"~"|"$HOME"){return "\"$HOME\"".into()}
    if let Some(p)=s.strip_prefix("~/").or_else(||s.strip_prefix("$HOME/")){
        return format!("\"$HOME\"/{}",quote(p))
    }
    quote(s)
}
pub(super) fn key_only(s:&V)->bool{!credentials::exists(s)||!text(&s["key"]).is_empty()}
pub(super) fn executable()->Result<PathBuf>{
    #[cfg(windows)]let p=PathBuf::from(env::var_os("SystemRoot").ok_or(IO)?).join("System32/OpenSSH/ssh.exe");
    #[cfg(not(windows))]let p=PathBuf::from("/usr/bin/ssh");
    if !p.is_absolute()||!crate::history::files::plain(&p).is_some_and(|m|m.is_file()){
        return Err((Code::SERVICE_UNAVAILABLE,"운영 체제의 OpenSSH 클라이언트를 확인하세요."))
    }
    Ok(p)
}
pub(super) fn args(s:&V,interactive:bool)->Result<Vec<String>>{
    registry::validate::server(s)?;
    let mut a=["-F","none","-o","BatchMode=yes","-o","StrictHostKeyChecking=yes",
        "-o","ConnectTimeout=8","-o","ServerAliveInterval=30","-o","ServerAliveCountMax=3",
        "-o","ClearAllForwardings=yes","-o","ForwardAgent=no","-o","UpdateHostKeys=no","-o","RequestTTY=no"].map(String::from).to_vec();
    if interactive{
        a.truncate(a.len()-2);
        a.push("-tt".into());
        if !key_only(s){a[3]="BatchMode=no".into()}
    }
    a.push("-p".into());a.push(s["port"].as_u64().unwrap_or(22).to_string());
    if !text(&s["key"]).is_empty(){
        let key=text(&s["key"]);
        if !crate::history::files::plain(Path::new(key)).is_some_and(|m|m.is_file()){
            return Err((Code::CONFLICT,"SSH 키 파일 경로를 확인하세요."))
        }
        a.extend(["-o".into(),"IdentitiesOnly=yes".into(),"-i".into(),key.to_owned()]);
    }
    a.push(text(&s["ssh"]).into());
    Ok(a)
}
pub(super) fn execute(s:&V,script:&str,timeout:u64)->Result<String>{
    registry::validate::server(s)?;
    if !key_only(s){return python::execute(s,script,timeout)}
    let mut cmd=Command::new(executable()?);
    cmd.args(args(s,false)?).arg(script);
    run::capture(cmd,None,timeout)
}

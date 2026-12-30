use super::*;
mod routes;
mod change;
use routes::{Route,inspect};
pub(super) use change::apply;
pub(super) const BRIDGE:u16=7795;
pub(super) const PRIVATE:u16=7796;
const SHARED:Error=(Code::CONFLICT,"다른 서비스가 포트를 사용 중입니다. 기존 설정을 유지합니다.");
const OFFLINE:Error=(Code::SERVICE_UNAVAILABLE,"Tailscale 연결 및 Serve 사용 설정을 확인하세요.");
pub(super) fn exe()->Option<PathBuf>{
    #[cfg(windows)]let paths=["ProgramFiles","ProgramFiles(x86)"].into_iter()
        .filter_map(std::env::var_os).map(|p|PathBuf::from(p).join("Tailscale/tailscale.exe"));
    #[cfg(not(windows))]let paths=["/usr/bin/tailscale","/usr/local/bin/tailscale"].into_iter().map(PathBuf::from);
    let result=paths.into_iter().find(|p|trusted(p));
    result
}
fn command(args:&[&str])->Result<String>{
    let mut cmd=Command::new(exe().ok_or(OFFLINE)?);
    cmd.args(args);
    ssh::run::capture(cmd,None,4).map_err(|_|OFFLINE)
}
fn read(args:&[&str])->Result<V>{
    let out=command(args)?;
    if out.trim().is_empty(){return Ok(json!({}))}
    serde_json::from_str(&out).map_err(|_|OFFLINE)
}
fn dns(s:&V)->Result<String>{
    let name=text(&s["Self"]["DNSName"]).trim_end_matches('.').to_ascii_lowercase();
    if s["BackendState"]!="Running"||!name.ends_with(".ts.net")||name.len()>253||
        name.split('.').any(|part|part.is_empty()||part.len()>63||part.starts_with('-')||part.ends_with('-')||
            !part.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'-')){return Err(OFFLINE)}
    Ok(name)
}
pub(super) fn name()->Result<String>{dns(&read(&["status","--json"])?)}
fn config(funnel:bool)->Result<V>{read(&[if funnel{"funnel"}else{"serve"},"status","--json"])}
pub(super) fn status(host:&str,p:u16,funnel:bool)->Result<(bool,bool)>{
    let route=inspect(&config(funnel)?,host,p,funnel);
    Ok((route==Route::Own,route==Route::Shared))
}

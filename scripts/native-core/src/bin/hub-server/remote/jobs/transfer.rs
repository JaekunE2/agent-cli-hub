use super::*;
use crate::{history::files::plain,library::files};
use std::{fs,io::{self,Read,Seek}};
mod upload;
mod storage;
pub(super) use storage::apply as storage_action;
#[cfg(test)]mod tests;
mod fetch;
mod mapping;
pub(super) mod rpc;
pub(super) use upload::pack;
pub(super) use fetch::retrieve;
pub(super) use mapping::plan;
const REJECT:Error=(Code::BAD_REQUEST,"전송 대상과 폴더 권한을 확인하세요. 기존 파일과 링크는 덮어쓰지 않습니다.");
const LIMIT:u64=16<<30;
pub(in crate::remote) fn name(p:&str)->bool{
    !p.is_empty()&&p.len()<=1024&&!p.contains(char::is_control)&&!p.contains(['<','>',':','"','\\','|','?','*'])&&
        p.split('/').all(|s|{
            let lower=s.to_ascii_lowercase();
            let base=lower.split('.').next().unwrap_or("");
            !s.is_empty()&&!s.ends_with(['.',' '])&&!matches!(base,"con"|"prn"|"aux"|"nul"|"conin$"|"conout$")&&
                !["com","lpt"].iter().any(|v|base.strip_prefix(v).is_some_and(|t|t.len()==1&&t.parse::<u8>().is_ok()))&&
                !sensitive(&lower)
        })
}
pub(in crate::remote) fn sensitive(s:&str)->bool{
    matches!(s,".git"|".hg"|".svn"|".env"|".ssh"|".aws"|".npmrc"|".pypirc"|".token"|".gnupg"|".codex"|".claude"|".config"|
        ".azure"|".kube"|"credentials"|"credentials.json"|"auth.json"|"gpu-servers.json"|".ccd-owner"|".ccd-history"|"id_rsa"|"id_ed25519")||
        s.starts_with(".env.")||s.ends_with(".key")||s.ends_with(".pem")||s.ends_with(".pfx")||s.ends_with(".p12")
}
fn folder(s:&str)->Result<PathBuf>{
    let p=files::absolute(s).map_err(|_|REJECT)?;
    if p.parent().is_none()||!files::directory(&p).unwrap_or(false)||["HOME","USERPROFILE","WINDIR","APPDATA","LOCALAPPDATA"].iter()
        .filter_map(std::env::var_os).any(|v|Path::new(&v)==p)||
        p.iter().any(|v|sensitive(&v.to_string_lossy().to_ascii_lowercase())){return Err(REJECT)}
    Ok(p)
}
pub(super) fn valid_id(s:&str)->bool{
    s.strip_prefix('g').and_then(|s|s.split_once('-')).is_some_and(|(n,h)|n.parse::<u64>().is_ok()&&
        matches!(h.len(),4|12)&&h.bytes().all(|b|b.is_ascii_hexdigit()))
}

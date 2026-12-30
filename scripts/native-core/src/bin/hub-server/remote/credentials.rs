use super::*;
use base64::{engine::general_purpose::STANDARD,Engine};
const UNAVAILABLE:Error=(Code::CONFLICT,"현재 Windows 계정의 SSH 자격 증명을 다시 확인하세요.");
pub(super) fn exists(s:&V)->bool{
    !text(&s["password"]).is_empty()||!text(&s["passwordDpapi"]).is_empty()
}
pub(super) fn save(s:&mut V,password:&str)->Result<()>{
    if password.len()>4096||password.contains(['\0','\r','\n']){return Err(BAD)}
    let encrypted=protect(password.as_bytes(),s,true)?;
    s["passwordDpapi"]=json!(STANDARD.encode(encrypted));
    s.as_object_mut().ok_or(BAD)?.remove("password");
    Ok(())
}
pub(super) fn read(s:&V)->Result<String>{
    if let Some(value)=s["passwordDpapi"].as_str(){
        let bytes=STANDARD.decode(value).map_err(|_|UNAVAILABLE)?;
        return String::from_utf8(protect(&bytes,s,false)?).map_err(|_|UNAVAILABLE)
    }
    s["password"].as_str().filter(|v|!v.is_empty()).map(String::from).ok_or(UNAVAILABLE)
}
fn protect(bytes:&[u8],s:&V,encrypt:bool)->Result<Vec<u8>>{
    if bytes.is_empty()||bytes.len()>16384{return Err(UNAVAILABLE)}
    let bind=format!("Hub SSH v1|{}|{}|{}",text(&s["id"]),text(&s["ssh"]),s["port"].as_u64().unwrap_or(22));
    crate::user_data::protect(bytes,&bind,encrypt).ok_or(UNAVAILABLE)
}

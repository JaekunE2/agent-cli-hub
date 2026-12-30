use super::*;
use std::path::Component;

fn file_url(raw:&str)->Option<String>{
    if raw.contains(['?','#','\\']){return None}
    let url=reqwest::Url::parse(raw).ok()?;
    if url.host_str().is_some_and(|h|h!="localhost"){return None}
    let encoded=url.path();
    let lower=encoded.to_ascii_lowercase();
    if lower.contains("%2f")||lower.contains("%5c"){return None}
    let s=percent_encoding::percent_decode_str(encoded).decode_utf8().ok()?;
    #[cfg(windows)]
    let s=s.strip_prefix('/')?;
    Some(s.to_string())
}

#[cfg(windows)]
fn drive(s:&str)->bool{
    let bytes=s.as_bytes();
    if bytes.len()<3||!bytes[0].is_ascii_alphabetic()||bytes[1]!=b':'||!matches!(bytes[2],b'\\'|b'/'){return false}
    let root=[bytes[0] as u16,58,92,0];
    // SAFETY: the drive root is local, NUL-terminated and lives through the call.
    let kind=unsafe{windows_sys::Win32::Storage::FileSystem::GetDriveTypeW(root.as_ptr())};
    matches!(kind,2|3|6)
}
fn safe(p:&Path)->bool{
    p.components().all(|part|match part{
        Component::ParentDir=>false,
        Component::Normal(name)=>name.to_str().is_some_and(|s|!s.ends_with(['.',' '])&&
            !s.contains([':', '*','?','"','<','>','|'])&&!s.chars().any(char::is_control)),
        _=>true,
    })
}
pub(super) fn absolute(raw:&str)->Option<PathBuf>{
    let raw=raw.trim();
    let value;
    let s=if raw.get(..7).is_some_and(|s|s.eq_ignore_ascii_case("file://")){
        value=file_url(raw)?;
        &value
    }else{raw};
    #[cfg(windows)]
    if !drive(s){return None}
    let p=Path::new(s);
    if !p.is_absolute()||s.starts_with("//")||!safe(p){return None}
    let clean:PathBuf=p.components().collect();
    let ancestors:Vec<_>=clean.ancestors().collect();
    for parent in ancestors.into_iter().rev(){
        match parent.symlink_metadata(){
            Ok(m) if crate::archive::file::plain(&m)=>{},
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>break,
            _=>return None
        }
    }
    Some(clean)
}
pub(super) fn relative(s:&str)->Option<PathBuf>{
    let p=PathBuf::from(s.replace('\\',"/"));
    if p.is_absolute()||p.has_root()||s.contains(':')||!safe(&p){return None}
    Some(p.components().collect())
}

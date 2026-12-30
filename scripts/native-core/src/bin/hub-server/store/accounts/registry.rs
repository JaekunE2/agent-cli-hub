use super::*;
use crate::library::files;
use std::{env,path::PathBuf};

#[derive(Deserialize,Default)]
struct Config{#[serde(rename="usageDir")]usage_dir:Option<String>}
#[derive(Deserialize,Default)]
struct Registry{#[serde(default)]accounts:Vec<Account>}

fn read<T:serde::de::DeserializeOwned+Default>(dir:&Path,name:&str)->Result<T,Fail>{
    let err=||fail(Code::SERVICE_UNAVAILABLE,"로컬 계정 목록을 읽을 수 없습니다.");
    if !files::directory(dir).map_err(|_|err())?{return Ok(T::default())}
    let Some(bytes)=files::read(&dir.join(name),2*1024*1024).map_err(|_|err())?else{return Ok(T::default())};
    serde_json::from_slice(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes)).map_err(|_|err())
}
fn directory()->Result<PathBuf,Fail>{
    let base=env::current_dir().map_err(|_|unavailable())?;
    let custom=match env::var_os("CCD_USAGE_DIR").filter(|s|!s.is_empty()){
        Some(path)=>Some(PathBuf::from(path)),
        None=>read::<Config>(&base,"config.json")?.usage_dir.filter(|s|!s.is_empty()).map(PathBuf::from)
    };
    let path=if let Some(path)=custom{base.join(path)}
    else{
        let local=base.with_file_name("ai-usage");
        if files::directory(&local).map_err(|_|unavailable())?{return Ok(local)}
        PathBuf::from(env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).ok_or_else(unavailable)?)
            .join("ai-usage-dashboard")
    };
    // Resolve a relative usageDir such as ../ai-usage without following links.
    let mut normalized=PathBuf::new();
    for part in path.components(){
        if part==std::path::Component::ParentDir{
            if !normalized.pop(){return Err(unavailable())}
        }else{normalized.push(part)}
    }
    files::absolute(normalized.to_str().ok_or_else(unavailable)?).map_err(|_|unavailable())
}
pub(super) fn load()->Result<Vec<Account>,Fail>{
    Ok(read::<Registry>(&directory()?,"accounts.json")?.accounts)
}
pub(super) fn selected(kind:&str,id:&str)->Result<V,Fail>{
    #[derive(Default,Deserialize)]
    struct Source{accounts:Vec<V>}
    let source=read::<Source>(&directory()?,"accounts.json")?;
    let mut matches=source.accounts.into_iter().filter(|a|a["id"]==id&&a["type"]==kind);
    let row=matches.next().ok_or_else(launch::invalid)?;
    if matches.next().is_some(){return Err(launch::invalid())}
    Ok(row)
}

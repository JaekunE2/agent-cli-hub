use serde_json::{json,Value};
use std::path::{Path,PathBuf};
use super::disk;
mod local;
mod metadata;
mod catalog;
#[cfg(test)] mod tests;
mod path;
pub(super) fn relative(s:&str)->Option<PathBuf>{path::relative(s)}

fn text(v:&Value)->&str{v.as_str().unwrap_or_default()}
pub(super) fn entries(source:&Value,data:&Value,base:Option<&Path>)->Option<Vec<Value>>{
    catalog::collect(source,data,base)
}
pub(super) fn repo(raw:&str)->Option<String>{
    let s=raw.trim().to_ascii_lowercase();
    let s=s.strip_prefix("https://github.com/").unwrap_or(&s);
    let s=s.strip_suffix('/').unwrap_or(s);
    let s=s.strip_suffix(".git").unwrap_or(s);
    static RE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9_-][a-z0-9_.-]{0,99}$").unwrap());
    RE.is_match(s).then(||s.to_owned())
}

pub(super) fn source(raw:&str)->Option<Value>{
    let raw=raw.trim();
    let lower=raw.to_ascii_lowercase();
    if let Some(name)=repo(raw){return Some(json!({"repo":name}))}
    let owner=lower.strip_prefix("https://github.com/").unwrap_or(&lower);
    let owner=owner.strip_suffix('/').unwrap_or(owner);
    if owner.len()<=39&&owner.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)&&
        owner.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'){return Some(json!({"owner":owner}))}
    if lower.starts_with("https://")||lower.starts_with("http://"){
        let mut url=crate::relay::config::endpoint(raw)?;
        if let Some(rest)=url.strip_prefix("https://github.com/"){
            let mut parts=rest.splitn(4,'/');
            let name=format!("{}/{}",parts.next()?,parts.next()?);
            repo(&name)?;
            if !matches!(&*parts.next()?.to_ascii_lowercase(),"raw"|"blob"){return None}
            let tail=parts.next()?;
            if !tail.to_ascii_lowercase().ends_with(".json"){return None}
            url=format!("https://raw.githubusercontent.com/{name}/{tail}");
        }
        return Some(json!({"url":url}))
    }
    Some(json!({"path":path::absolute(raw)?}))
}

pub(super) fn asset_file(file:&str)->bool{
    static RE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"^(?:icon\.(?:png|svg|webp|jpg)|screenshots/[a-z0-9_.-]+\.(?:png|jpe?g|webp|svg))$").unwrap());
    RE.is_match(&file.to_ascii_lowercase())
}

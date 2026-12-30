use super::*;
use std::{path::PathBuf,sync::LazyLock};
mod expand;
pub(crate) use expand::expand_chat;
const START:&str="Read the entire UTF-8 file at \"";
const END:&str="\". Its contents are my chat message. Respond to that message. Do not edit the file.";
const BAD:&str="작업 지시 파일을 확인할 수 없습니다. 기존 파일은 유지했습니다.";
fn folder()->Option<PathBuf>{
    Some(std::env::current_dir().ok()?.join("data").join("project-prompts"))
}
fn store(body:&str,cmd:&str)->Option<String>{
    let root=folder()?;
    files::ensure(root.parent()?).ok()?;
    files::ensure(&root).ok()?;
    let bytes=body.as_bytes();
    let path=root.join(format!("{}.md",crate::schedule::storage::digest(bytes)));
    if files::read(&path,bytes.len()).ok()?.is_none(){
        let _=files::create(&path,bytes);
    }
    if files::read(&path,bytes.len()).ok()??!=bytes{return None}
    let path=path.to_str()?;
    if path.contains(['"','\r','\n']){return None}
    let name=cmd.rsplit(['\\','/']).next()?.to_ascii_lowercase();
    if matches!(name.as_str(),"wsl"|"wsl.exe")&&path.as_bytes().get(1)==Some(&b':'){
        return Some(format!("/mnt/{}/{}",path[..1].to_ascii_lowercase(),path[3..].replace('\\',"/")))
    }
    Some(path.into())
}
fn needs(s:&str)->bool{
    static MARK:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"[\p{P}\p{S}\p{Cf}&&[^\x00-\x7f]]").unwrap());
    cfg!(windows)&&(s.len()>1000||MARK.is_match(s))
}
pub(crate) fn prepare_chat(s:&str,cmd:&str,token:&str)->std::result::Result<String,&'static str>{
    if !needs(s)||s.trim_start().starts_with('/'){return Ok(s.into())}
    if s.len()>1048576||s.chars().any(|c|c.is_control()&&!matches!(c,'\r'|'\n'|'\t')){return Err(BAD)}
    let path=store(&clean(s,token),cmd).ok_or(BAD)?;
    Ok(format!("{START}{path}{END}"))
}
pub(in crate::projects) fn project(body:String)->Option<String>{
    if !needs(&body){return Some(body)}
    let path=store(&body,"")?;
    Some(format!("Read the entire UTF-8 project task file at \"{path}\" and execute its instructions. Use it as the task specification, including its completion criteria. Do not edit the task file."))
}

use super::*;
use std::path::Path;
mod engine;
mod health;
mod files;
mod api;
mod organize;
#[path="../../../../convert/documents/mod.rs"]
mod docs;
#[path="../../../../convert/jelly/mod.rs"]
mod jelly;
fn origin(port:u16)->Result<String>{
    static URL:std::sync::Mutex<Option<String>>=std::sync::Mutex::new(None);
    let mut active=URL.lock().map_err(|_|IO)?;
    if let Some(value)=active.as_ref(){return Ok(value.clone())}
    let path=root()?.join("jelly/out");
    if !installed(&path.join("hub-tools/index.html")){return Err(FAIL)}
    let url=jelly::start(path,Some(port)).map_err(|_|IO)?;
    *active=Some(url.clone());
    Ok(url)
}
pub(crate) use api::{local,remote};
const CAP:usize=128*1024*1024;
const FAIL:StatusCode=StatusCode::UNPROCESSABLE_ENTITY;
fn root()->Result<PathBuf>{
    let dir=PathBuf::from(env::var_os("LOCALAPPDATA").ok_or(IO)?);
    if !dir.is_absolute(){return Err(IO)}
    Ok(dir.join("AgentCliHub/Converters/47c7a5e3-24202e24"))
}
fn read_output(p:&Path,limit:usize)->Result<Vec<u8>>{
    crate::library::files::read(p,limit).map_err(|_|FAIL)?.ok_or(FAIL)
}
fn installed(file:&Path)->bool{
    file.parent().is_some_and(|dir|crate::library::files::directory(dir).unwrap_or(false))&&
        crate::history::files::plain(file).is_some_and(|m|m.is_file())
}
fn exe()->Result<PathBuf>{
    let file=root()?.join("engine/filee-cli.exe");
    installed(&file).then_some(file).ok_or(FAIL)
}
fn valid(ext:&str)->bool{
    let part=|s:&str,n|!s.is_empty()&&s.len()<=n&&s.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||b"_+-".contains(&c));
    let (first,last)=ext.split_once('.').map_or((ext,None),|(a,b)|(a,Some(b)));
    part(first,20)&&last.is_none_or(|s|part(s,10))
}
pub(super) fn get(q:&V,relay:bool,port:u16)->Result<V>{
    match text(&q["op"]){
        "health"=>Ok(health::check(port,relay)),
        "status"=>{
            let jelly=root().is_ok_and(|p|installed(&p.join("jelly/out/index.html"))&&installed(&p.join("jelly/out/hub-tools/index.html")));
            Ok(json!({"filee":exe().is_ok(),"organize":docs::list(&[]),"jelly":!relay&&jelly,"localOnly":relay&&jelly,"jellyInstalled":jelly}))
        }
        "targets"=>{
            let data=engine::targets(text(&q["ext"]),None)?;
            Ok(json!({"targets":data["targets"],"needsEngines":data["needsEngines"]}))
        }
        "jelly" if relay=>Err(StatusCode::FORBIDDEN),
        "jelly"=>Ok(json!({"origin":origin(port)?})),
        _=>Err(BAD)
    }
}

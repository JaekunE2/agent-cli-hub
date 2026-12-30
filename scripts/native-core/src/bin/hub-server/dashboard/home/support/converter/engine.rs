use super::*;
use std::{process::{Command,Stdio},io::{Read,Seek},sync::{Mutex,LazyLock},collections::HashMap,time::SystemTime};

pub(super) fn invoke(path:&Path,args:&[&str])->Result<V>{
    let mut cmd=Command::new(path);
    cmd.args(args).arg("--json").current_dir(path.parent().ok_or(FAIL)?);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut f=tempfile::tempfile().map_err(|_|IO)?;
    let status=cmd.stdin(Stdio::null()).stderr(Stdio::null()).stdout(f.try_clone().map_err(|_|IO)?).status().map_err(|_|FAIL)?;
    if !status.success()||f.metadata().map_err(|_|IO)?.len()>4194304{return Err(FAIL)}
    f.rewind().map_err(|_|IO)?;
    serde_json::from_reader(f.take(4194304)).map_err(|_|FAIL)
}
type Formats=(Option<SystemTime>,HashMap<String,V>);
static CACHE:LazyLock<Mutex<Formats>>=LazyLock::new(Default::default);
pub(super) fn formats(path:&Path,id:&str)->Result<V>{
    let stamp=path.metadata().and_then(|m|m.modified()).map_err(|_|FAIL)?;
    let mut cache=CACHE.lock().map_err(|_|IO)?;
    if cache.0!=Some(stamp){cache.0=Some(stamp);cache.1.clear()}
    if let Some(entry)=cache.1.get(id){return Ok(entry.clone())}
    let args=["formats",id];
    let out=invoke(path,&args[..if id.is_empty(){1}else{2}])?;
    cache.1.insert(id.to_owned(),out.clone());
    Ok(out)
}
pub(super) fn targets(ext:&str,to:Option<&str>)->Result<V>{
    if !valid(ext)||to.is_some_and(|s|!valid(s)||s.starts_with('-')){return Err(BAD)}
    let path=exe()?;
    let all=formats(&path,"")?;
    let list=rows(&all["formats"]);
    let input=list.iter().find(|f|rows(&f["extensions"]).iter().any(|a|a==ext)).ok_or(BAD)?;
    let id=text(&input["id"]);
    if id.is_empty()||id.starts_with('-'){return Err(FAIL)}
    let dest=formats(&path,id)?;
    if let Some(to)=to{
        if !list.iter().any(|f|f["id"]==to&&f["writable"]==true)||
            !rows(&dest["targets"]).iter().any(|s|s==to){return Err(BAD)}
    }
    Ok(dest)
}

use super::*;
use std::sync::LazyLock;
static PRIVATE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r"(?i)(?:^|[._ -])(?:secrets?|passwords?|credentials?|cookies?|tokens?|auth|private|api[_-]?key|project-prompts|artifacts-store|id_rsa|id_ed25519|accounts?)(?:[._ -]|$)"
).unwrap());

pub(super) fn safe(s:&str)->Result<PathBuf,Fail>{
    let p=files::absolute(s).map_err(|_|denied())?;
    validate(p,false)
}
pub(super) fn listed(key:&str,s:&str)->Result<PathBuf,Fail>{
    let p=files::absolute(s).map_err(|_|denied())?;
    let brain=p.parent().is_some_and(|dir|dir.ends_with(key)&&brain::folder(key).as_deref()==Some(dir));
    validate(p,brain)
}
pub(super) fn validate(p:PathBuf,brain:bool)->Result<PathBuf,Fail>{
    let name=p.file_name().and_then(|s|s.to_str()).ok_or_else(denied)?;
    if name.starts_with('.')||(!brain&&p.iter().any(|s|s.to_string_lossy().starts_with('.')))||
        brain&&name.to_ascii_lowercase().ends_with(".metadata.json")||
        p.ancestors().filter_map(Path::file_name).any(|n|PRIVATE.is_match(&n.to_string_lossy()))||
        matches!(&*name.to_ascii_lowercase(),"config.json"|"app-runs.json"|"apps.json"|"settings.json"|"session-groups.json")||
        name.ends_with(['.',' '])||!media::allowed(&ext(&p)){return Err(denied())}
    Ok(p)
}
pub(super) fn ext(p:&Path)->String{
    p.extension().and_then(|e|e.to_str()).unwrap_or("").to_ascii_lowercase()
}
pub(super) fn inspect(path:&Path)->Result<Option<(fs::File,V)>,Fail>{
    if !files::directory(path.parent().ok_or_else(denied)?).map_err(|_|denied())?{return Ok(None)}
    let size=match path.symlink_metadata(){
        Ok(m)=>m.len(),Err(e) if e.kind()==ErrorKind::NotFound=>return Ok(None),_=>return Err(denied())
    };
    let f=file::checked(path,size).ok_or_else(denied)?;
    let meta=f.metadata().map_err(|_|changed())?;
    let ms=|time:std::io::Result<std::time::SystemTime>|time.ok()?.duration_since(std::time::UNIX_EPOCH).ok().map(|v|v.as_millis() as u64);
    let suffix=ext(path);
    let (kind,_)=media::kind(&suffix);
    let info=json!({"path":path,"size":size,"name":path.file_name().and_then(|n|n.to_str()),
        "mtime":ms(meta.modified()),"createdAt":ms(meta.created()),"ext":suffix,"kind":kind,"main":true});
    Ok(Some((f,info)))
}
pub(super) mod media;

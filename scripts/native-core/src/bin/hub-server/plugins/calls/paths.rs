use super::*;

pub(super) fn date(raw:&str)->Result<String>{
    if raw.len()!=10||!raw.bytes().all(|c|c==b'-'||c.is_ascii_digit())||
        chrono::NaiveDate::parse_from_str(raw,"%Y-%m-%d").is_err(){return Err(BAD)}
    Ok(raw.into())
}
pub(super) fn day(q:&Params)->Result<String>{date(q.get("date").ok_or(BAD)?)}
pub(super) fn leaf(s:&str)->Result<&str>{
    if s.is_empty()||s.trim()!=s||s.contains(['\\','/'])||s.len()>230||s.starts_with('.')||
        drives::leaf(s,false)?!=s{return Err(BAD)}
    Ok(s)
}
pub(super) fn audio(s:&str)->bool{
    leaf(s).is_ok()&&s.rsplit_once('.').is_some_and(|(_,ext)|
        matches!(ext.to_ascii_lowercase().as_str(),"m4a"|"mp3"|"wav"|"ogg"|"aac"|"amr"|"3gp"|"flac"|"opus"))
}
pub(super) fn dir(kind:&str)->Result<PathBuf>{
    let key=match kind{"summaries"=>"summariesDir","transcripts"=>"transcriptsDir","logs"=>"logsDir",_=>return Err(BAD)};
    if let Some(s)=cfg()?[key].as_str(){return files::absolute(s).map_err(|_|BAD)}
    Ok(std::env::current_dir().map_err(|_|IO)?.join(ROOT).join(kind))
}
pub(super) fn local()->Result<PathBuf>{
    let src=&cfg()?["source"];
    let raw=src["dir"].as_str().unwrap_or_else(||text(&src["root"]));
    let p=files::absolute(raw).map_err(|_|BAD)?;
    if p.parent().is_none(){return Err(BAD)}
    Ok(p)
}
pub(super) fn exists(dir:&FsPath)->Result<bool>{files::directory(dir).map_err(|_|IO)}
pub(super) fn ensure(dir:&FsPath)->Result<()>{
    if exists(dir)?{return Ok(())}
    let parent=dir.parent().ok_or(BAD)?;
    if !exists(parent)?{ensure(parent)?}
    files::ensure(dir).map_err(|_|IO)
}
pub(super) fn body(p:&FsPath,max:usize)->Result<Option<String>>{
    if !exists(p.parent().ok_or(BAD)?)?{return Ok(None)}
    files::read(p,max).map_err(|_|IO)?.map(|data|String::from_utf8(data).map_err(|_|IO)).transpose()
}

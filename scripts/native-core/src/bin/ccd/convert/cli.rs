use super::*;
pub(super) fn path(input:&str)->Result<PathBuf>{
    if input.trim().is_empty()||input.chars().any(char::is_control)||input.replace('/',r"\").starts_with(r"\\"){return Err(BAD)}
    let p=std::path::absolute(input).map_err(|_|BAD)?;
    if p.components().any(|c|matches!(c,std::path::Component::Normal(v) if v.to_string_lossy().contains(':'))){return Err(BAD)}
    Ok(p)
}
pub(super) fn save(a:&Args,id:&str,ext:&str,bytes:&[u8])->Result<V>{
    let dst=path(a.get("out"))?;
    if !dst.extension().is_some_and(|e|e.eq_ignore_ascii_case(ext)){return Err(BAD)}
    output(&dst,bytes)?;
    Ok(json!({"tool":id,"path":dst,"bytes":bytes.len()}))
}
pub(super) fn filee(a:&Args)->Result<V>{
    if a.words.len()!=3||a.has("pages")||a.has("steps")||a.has("input"){return Err(BAD)}
    let file=path(a.pos(2))?;
    let src=file.file_name().and_then(|s|s.to_str()).ok_or(BAD)?.to_ascii_lowercase();
    let formats=engine::formats(&exe()?,"")?;
    let ext=rows(&formats["formats"]).iter().flat_map(|f|rows(&f["extensions"]))
        .map(text).filter(|s|valid(s)&&src.ends_with(&format!(".{s}"))).max_by_key(|e|e.len());
    if a.pos(1)=="targets"{
        if a.has("out")||a.has("to"){return Err(BAD)}
        return match ext{Some(e)=>engine::targets(e,None),None=>Ok(json!({"targets":[]}))}
    }
    let ext=ext.ok_or(BAD)?;
    if !a.has("out")||!valid(a.get("to")){return Err(BAD)}
    let data=read_output(&file,134217728)?;
    let (ext,result)=files::run(&json!({"ext":ext,"to":a.get("to")}),&data,134217728)?;
    save(a,"filee",&ext,&result)
}

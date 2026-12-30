use super::*;
pub fn published(app:&V,r:&V,action:&str)->Option<String>{
    if !app["actions"].as_array()?.iter().any(|a|a["id"]==action){return None}
    let root=Path::new(app["cwd"].as_str()?);
    if !root.is_absolute()||text(&app["cwd"]).starts_with([ '\\','/' ])&&cfg!(windows){return None}
    if !file::directory(root){return None}
    let real=root.canonicalize().ok()?;
    let (dir,glob,default)=match text(&r["kind"]){
        "view"=>("viewDir","viewGlob","*.html"),
        "data"=>("dataDir","dataGlob","*.json"),
        _=>return None
    };
    let rel=app["outputs"][dir].as_str().filter(|v|!v.is_empty())?;
    let path=Path::new(r["path"].as_str()?);
    let parent=path.parent()?;
    if root.join(rel)!=parent{return None}
    let mut check=root.to_owned();
    for part in parent.strip_prefix(root).ok()?.components(){
        if !matches!(part,std::path::Component::Normal(_)){return None}
        check.push(part);
        match check.symlink_metadata(){
            Ok(m) if m.is_dir()&&file::plain(&m)=>{},
            Err(e) if e.kind()==std::io::ErrorKind::NotFound=>break,
            _=>return None
        }
    }
    let pattern=app["outputs"][glob].as_str().filter(|s|!s.is_empty()).unwrap_or(default).trim();
    if pattern.len()>4096{return None}
    let body=regex::escape(if pattern.is_empty(){"*"}else{pattern}).replace(r"\*",".*").replace(r"\?",".");
    if !regex::Regex::new(&format!("(?i)^{body}$")).ok()?.is_match(path.file_name()?.to_str()?){return None}
    let cwd=real.to_str()?;
    Some(cwd.strip_prefix(r"\\?\").unwrap_or(cwd).into())
}

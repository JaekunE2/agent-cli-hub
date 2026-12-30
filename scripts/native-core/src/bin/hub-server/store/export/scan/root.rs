use super::*;

fn identity(p:&Path)->Result<PathBuf,Fail>{
    let p=p.canonicalize().map_err(|_|denied())?;
    Ok(PathBuf::from(p.to_string_lossy().to_lowercase()))
}
fn installed(app:&V,rel:&Path)->bool{
    let mut parts=rel.iter().filter_map(|c|c.to_str());
    parts.next()==Some("data")&&parts.next()==Some("store-apps")&&
        parts.next().is_some_and(|s|s.starts_with("package-")&&s.len()>8)&&
        parts.next()==Some("files")&&!text(&app["storeSource"]["key"]).is_empty()&&
        !text(&app["storeSource"]["manifestId"]).is_empty()
}

pub(super) fn checked(app:&V)->Result<PathBuf,Fail>{
    let raw=text(&app["cwd"]);
    let path=files::absolute(raw).map_err(|_|denied())?;
    let src=registry::source(raw).ok_or_else(denied)?;
    if Path::new(text(&src["path"]))!=path||!files::directory(&path).unwrap_or(false){return Err(denied())}
    let root=identity(&path)?;
    let hub=identity(&std::env::current_dir().map_err(|_|denied())?)?;
    if root.parent().is_none()||hub.starts_with(&root){return Err(denied())}
    if let Ok(rel)=root.strip_prefix(&hub){
        let first=rel.iter().next().and_then(|c|c.to_str());
        if matches!(first,Some("data"|"uploads"|"public"|"node_modules"|"runtime"|"logs"))&&!installed(app,rel){
            return Err(denied())
        }
    }
    for name in ["USERPROFILE","HOME","APPDATA","LOCALAPPDATA","TEMP","TMP","SystemRoot","ProgramData","ProgramFiles","ProgramFiles(x86)"]{
        let Some(p)=std::env::var_os(name).map(PathBuf::from).filter(|p|p.is_absolute())else{continue};
        let Ok(p)=identity(&p)else{continue};
        if p.starts_with(&root)||(matches!(name,"SystemRoot"|"ProgramData"|"ProgramFiles"|"ProgramFiles(x86)")&&root.starts_with(p)){
            return Err(denied())
        }
    }
    if root.iter().any(|c|matches!(c.to_str(),Some(".ssh"|".agent-cli-hub"|".git"|".codex"|".config"|".aws"|".claude"))){
        return Err(denied())
    }
    Ok(path)
}

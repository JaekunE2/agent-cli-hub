use super::*;

pub(super) fn package(hub:&Path,app:&V,force:bool)->Result<PathBuf,Fail>{
    let root=hub.join("data/store-apps");
    let cwd=files::absolute(text(&app["cwd"])).map_err(|_|conflict())?;
    let rel=cwd.strip_prefix(&root).ok().and_then(Path::to_str)
        .and_then(registry::relative).ok_or_else(conflict)?;
    let mut parts=rel.iter();
    let dir=parts.next().and_then(|n|n.to_str()).filter(|s|s.starts_with("package-")&&s.len()>8)
        .ok_or_else(conflict)?;
    if parts.next()!=Some(std::ffi::OsStr::new("files")){return Err(conflict())}
    let raw=disk::read(&cwd.join("app.json"),128*1024).and_then(|b|disk::parse(&b)).ok_or_else(conflict)?;
    let source=&app["storeSource"];
    let key=text(&source["key"]);
    let (prefix,repo)=if key.starts_with("local:"){("loc",key)}else{("gh",text(&source["repo"]))};
    let manifest=text(&raw["id"]);
    let hash=digest(format!("{repo}/{manifest}").as_bytes());
    if repo.is_empty()||key.is_empty()||manifest.is_empty()||source["manifestId"]!=manifest||
        app["id"]!=format!("{prefix}-{}",&hash[..20])||
        text(&raw["hubPlugin"]).trim()!=text(&app["hubPlugin"]){return Err(conflict())}
    if files::read(&cwd.join("uninstall.ps1"),1024*1024).map_err(|_|conflict())?.is_some()&&!force{
        return Err(fail(Code::CONFLICT,"uninstall.ps1 자동 실행은 지원하지 않습니다. 스크립트를 건너뛰려면 강제 제거하세요."))
    }
    Ok(root.join(dir))
}

pub(super) fn unshared(store:&V,app:&V,path:&Path)->Result<(),Fail>{
    let root=PathBuf::from(path.to_string_lossy().to_lowercase());
    for a in rows(&store["apps"]).iter().filter(|a|a["id"]!=app["id"]){
        let p=text(&a["cwd"]);
        if p.is_empty(){continue}
        let other=files::absolute(p).map_err(|_|conflict())?;
        let other=PathBuf::from(other.to_string_lossy().to_lowercase());
        if other.starts_with(&root){return Err(conflict())}
    }
    Ok(())
}

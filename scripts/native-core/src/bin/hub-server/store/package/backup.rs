use super::*;

pub(super) fn idle(old:&V,new:&V)->Result<(),Fail>{
    let runs=std::env::current_dir().map_err(|_|unavailable())?.join("data/app-runs.json");
    if runs.try_exists().map_err(|_|unavailable())?{
        let data=disk::read(&runs,16*1024*1024).and_then(|b|disk::parse(&b)).filter(V::is_object).ok_or_else(unavailable)?;
        if rows(&data[text(&old["id"])]).iter().any(|r|r["status"]=="running"){
            return Err(bad("실행 중인 앱은 업데이트할 수 없습니다."))
        }
    }
    runtime::idle(old,new)
}

pub(super) fn preserve(pkg:&Package,old:&V)->Result<local_pkg::Preserved,Fail>{
    let src=Path::new(text(&old["cwd"]));
    let root=pkg.stage.path().parent().ok_or_else(unavailable)?;
    let rel=src.strip_prefix(root).map_err(|_|conflict())?;
    let mut parts=rel.iter();
    if !parts.next().and_then(|s|s.to_str()).is_some_and(|s|s.starts_with("package-"))
        ||parts.next()!=Some(std::ffi::OsStr::new("files")){return Err(conflict())}
    let mut folders=vec!["data".to_owned()];
    for v in [&old["outputs"]["dataDir"],&old["outputs"]["viewDir"]].into_iter()
        .chain(rows(&pkg.raw["keepOnUpdate"]).iter().take(10)){
        if let Some(s)=v.as_str().filter(|s|!s.is_empty()){folders.push(s.to_owned())}
    }
    let plugin=text(&pkg.app["hubPlugin"]);
    if !plugin.is_empty(){
        let p=registry::relative(&plugin.to_lowercase()).ok_or_else(invalid)?;
        for folder in &folders{
            let dir=registry::relative(&folder.to_lowercase()).ok_or_else(invalid)?;
            if p.starts_with(&dir)||dir.starts_with(&p){return Err(bad("보존 폴더와 플러그인 경로가 겹칩니다."))}
        }
    }
    local_pkg::preserve(src,Path::new(text(&pkg.app["cwd"])),folders)
}

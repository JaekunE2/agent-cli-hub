use super::*;
use crate::library::files;

fn setup()->Result<tempfile::TempDir,Fail>{
    let data=std::env::current_dir().map_err(|_|unavailable())?.join("data");
    let root=data.join("store-apps");
    files::ensure(&data).and_then(|_|files::ensure(&root)).map_err(|_|unavailable())?;
    tempfile::Builder::new().prefix("package-").tempdir_in(root).map_err(|_|unavailable())
}
pub(super) fn stage(e:V,zip:Option<github::Release>,prev:&V)->Result<Package,Fail>{
    let stage=setup()?;
    let dir=stage.path().join("files");
    std::fs::create_dir(&dir).map_err(|_|unavailable())?;
    let (cwd,hash,mut version,prefix,key)=if let Some(pkg)=zip{
        let cwd=github::unpack(&dir,pkg.bytes)?;
        (cwd,pkg.hash,pkg.version,"gh",&e["repo"])
    }else{
        let path=Path::new(e["local"].as_str().ok_or_else(invalid)?);
        let cwd=dir.join(path.file_name().ok_or_else(invalid)?);
        std::fs::create_dir(&cwd).map_err(|_|unavailable())?;
        let hash=local_pkg::stage(path,&cwd)?;
        (cwd,hash,text(&e["version"]).to_owned(),"loc",&e["key"])
    };
    let raw=disk::read(&cwd.join("app.json"),128*1024).and_then(|v|disk::parse(&v))
        .filter(V::is_object).ok_or_else(||bad("올바른 app.json이 필요합니다."))?;
    let identity=format!("{}/{}",text(key),text(&raw["id"]));
    let id=format!("{prefix}-{}",&digest(identity.as_bytes())[..20]);
    if prefix=="loc"{
        version=raw["version"].as_str().filter(|s|!s.is_empty()).unwrap_or("local").into()
    }
    let source=json!({"key":e["key"],"repo":e["repo"],"version":version,"digest":hash,"manifestId":raw["id"]});
    let app=manifest::normalize(&raw,&cwd,&id)?;
    let review=describe::preview(&app,&raw,&e,&source,prev)?;
    Ok(Package{stage,app,raw,review,source})
}

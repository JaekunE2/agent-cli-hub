use super::*;
#[cfg(windows)] mod environment;
#[cfg(windows)] mod process;

pub(super) fn run(pkg:&Package)->Result<V,Fail>{
    if pkg.review["hasSetup"]!=true{return Ok(V::Null)}
    #[cfg(not(windows))]
    return Err(bad("setup.ps1은 Windows에서만 지원합니다."));
    #[cfg(windows)]{
        let cwd=Path::new(text(&pkg.app["cwd"]));
        let root=pkg.stage.path().join("files");
        if !cwd.is_absolute()||!cwd.starts_with(&root)
            ||!crate::library::files::directory(cwd).unwrap_or(false)
            ||pkg.app["storeSource"]["digest"]!=pkg.source["digest"]
            ||pkg.source["digest"].as_str().is_none_or(str::is_empty){
            return Err(conflict())
        }
        let path=cwd.join("setup.ps1");
        let size=path.symlink_metadata().map_err(|_|conflict())?.len();
        // Keep the single, non-reparse file locked against edits and replacement while running.
        let _script=crate::archive::file::checked(&path,size).ok_or_else(conflict)?;
        let bytes=disk::read(&cwd.join("app.json"),128*1024).ok_or_else(conflict)?;
        if disk::parse(&bytes).as_ref()!=Some(&pkg.raw){return Err(conflict())}
        let limit=&pkg.raw["setupTimeoutSec"];
        let timeout=limit.as_f64().or_else(||text(limit).trim().parse().ok())
            .filter(|n|n.is_finite()&&*n!=0.).unwrap_or(300.).clamp(60.,3600.);
        let now=||chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
        let started=now();
        let id=crate::auth::random().map_err(|_|unavailable())?;
        let cmd=environment::command(&pkg.app,cwd)?;
        process::wait(cmd,std::time::Duration::from_secs_f64(timeout))?;
        Ok(json!({"runId":id,"appId":pkg.app["id"],"actionId":"__setup__","actionLabel":"__setup__",
            "kind":"command","status":"ok","startedAt":started,"finishedAt":now(),"stdout":"","stderr":""}))
    }
}

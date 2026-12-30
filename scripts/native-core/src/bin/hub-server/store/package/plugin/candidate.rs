use super::*;

pub(super) fn settings(hub:&Path,app:&V)->Result<Vec<u8>,Fail>{
    let dir=hub.to_str().ok_or_else(invalid)?;
    let vars=regex::Regex::new(r"\{\{([a-zA-Z0-9_.-]+)\}\}").unwrap();
    let mut values=json!({});
    for field in rows(&app["settings"]){
        let key=text(&field["key"]);
        let value=text(app["env"].get(key).unwrap_or(&field["default"]));
        let resolved=vars.replace_all(value,|m:&regex::Captures|match &m[1]{
            "HUB_DIR"=>dir,"APP_DIR"=>text(&app["cwd"]),_=>""
        });
        values[key]=json!(resolved);
    }
    serde_json::to_vec_pretty(&values).map_err(|_|invalid())
}

// The package must never supply live settings files, including under a subfolder.
fn scrub(root:&Path)->Result<(),Fail>{
    let mut dirs=vec![root.to_owned()];
    while let Some(dir)=dirs.pop(){
        for entry in fs::read_dir(&dir).map_err(|_|unavailable())?{
            let path=entry.map_err(|_|unavailable())?.path();
            let m=path.symlink_metadata().map_err(|_|unavailable())?;
            if !crate::archive::file::plain(&m){return Err(conflict())}
            if m.is_dir(){dirs.push(path)}
            else if path.file_name().and_then(|n|n.to_str()).is_some_and(|n|n.eq_ignore_ascii_case("settings.json")){
                fs::remove_file(path).map_err(|_|unavailable())?;
            }
        }
    }
    Ok(())
}
pub(super) fn prepare(hub:&Path,dir:&Path,src:&Path,pkg:&Package)->Result<(),Fail>{
    fs::create_dir(dir).map_err(|_|unavailable())?;
    local_pkg::stage(src,dir)?;
    scrub(dir)?;
    // Verify the copied tree again after setup and exclusion of package settings.
    let app=json!({"id":pkg.app["id"],"cwd":dir.parent(),"hubPlugin":"candidate"});
    let check=describe::preview(&app,&V::Null,&V::Null,&pkg.source,&V::Null)?;
    if check["installs"]["plugin"]!=pkg.review["installs"]["plugin"]{return Err(conflict())}
    files::atomic(&dir.join(".store-app"),text(&pkg.app["id"]).as_bytes()).map_err(|_|unavailable())?;
    files::create(&dir.join("settings.json"),&settings(hub,&pkg.app)?).map_err(|_|unavailable())
}

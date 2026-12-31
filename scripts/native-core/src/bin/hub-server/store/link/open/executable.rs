use super::*;
use std::env;

#[cfg(windows)]
fn pinned_codex()->Option<std::path::PathBuf>{
    use std::os::windows::fs::MetadataExt;
    let cfg=crate::sessions::disk::File::open("config.json").ok()?.read().ok()??;
    let file=files::absolute(cfg["codex"].as_str()?).ok()?;
    let managed=std::path::PathBuf::from(env::var_os("USERPROFILE")?).join(".agent-cli-hub/tools/codex");
    if !file.starts_with(managed)||file.file_name()? != "codex.exe"||!files::directory(file.parent()?).ok()?{return None}
    let meta=file.symlink_metadata().ok()?;
    (meta.is_file()&&meta.file_attributes()&0x400==0).then_some(file)
}

#[cfg(windows)]
fn user_bins(agent:&str)->Vec<std::path::PathBuf>{
    let mut dirs=Vec::new();
    for (key,sub) in [("USERPROFILE",".local/bin"),("APPDATA","npm"),("LOCALAPPDATA",match agent{
        "cursor-agent"=>"cursor-agent","agy"=>"agy/bin",_=>""
    })]{
        if let Some(dir)=env::var_os(key).map(std::path::PathBuf::from).filter(|p|p.is_absolute()&&!sub.is_empty()){
            dirs.push(dir.join(sub));
        }
    }
    dirs
}

#[cfg(windows)]
pub(crate) fn extend_shell_path(dirs:&mut Vec<std::path::PathBuf>){
    for cli in ["claude","codex","agy","cursor-agent"]{
        for dir in user_bins(cli){
            if !dirs.contains(&dir)&&["exe","cmd"].iter().any(|ext|dir.join(format!("{cli}.{ext}")).is_file()){
                dirs.push(dir);
            }
        }
    }
    if let Some(dir)=pinned_codex().and_then(|f|f.parent().map(Path::to_owned)){
        if !dirs.contains(&dir){dirs.push(dir)}
    }
}

// Resolve a fixed CLI from managed installs and absolute search paths only.
pub(crate) fn resolve(agent:&str,args:V)->Result<V,Fail>{
    let agent=if agent=="cursor"{"cursor-agent"}else{agent};
    #[cfg(windows)]
    if agent=="codex"{
        if let Some(file)=pinned_codex(){return Ok(json!({"cmd":file,"args":args}))}
    }
    let paths=env::var_os("PATH").unwrap_or_default();
    let name=if cfg!(windows){format!("{agent}.exe")}else{agent.to_owned()};
    let paths:Vec<_>=env::split_paths(&paths).filter(|p|p.is_absolute()).collect();
    #[cfg(windows)]
    let paths=if matches!(agent,"codex"|"claude"|"cursor-agent"|"agy"){
        paths.into_iter().chain(user_bins(agent)).collect::<Vec<_>>()
    }else{paths};
    if let Some(file)=paths.iter().map(|p|p.join(&name)).find(|p|p.is_file()){
        return Ok(json!({"cmd":file,"args":args}))
    }
    #[cfg(windows)]
    if matches!(agent,"codex"|"claude"|"cursor-agent"|"agy"){
        let root=env::var_os("SystemRoot").ok_or_else(offline)?;
        let cmd=Path::new(&root).join("System32").join("cmd.exe");
        if let Some(path)=paths.iter().map(|p|p.join(format!("{agent}.cmd"))).find(|p|p.is_file()){
            if !cmd.is_absolute()||path.to_str().is_none_or(|s|s.contains(['&','|','<','>','%','!','^','"','\r','\n'])){
                return Err(offline())
            }
            let mut argv=vec![json!("/d"),json!("/c"),json!(path)];
            argv.extend_from_slice(rows(&args));
            return Ok(json!({"cmd":cmd,"args":argv}))
        }
    }
    Err(fail(Code::CONFLICT,"선택한 CLI 실행 파일을 찾지 못했습니다."))
}

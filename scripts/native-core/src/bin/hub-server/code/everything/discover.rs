use super::*;
fn find(name:&str)->Option<PathBuf>{
    let mut dirs=Vec::new();
    if let Some(p)=env::var_os("PATH"){dirs.extend(env::split_paths(&p))}
    for k in ["ProgramFiles","ProgramFiles(x86)","LOCALAPPDATA"]{
        if let Some(dir)=env::var_os(k){
            dirs.push(PathBuf::from(dir).join(if k=="LOCALAPPDATA"{"Programs/Everything"}else{"Everything"}));
        }
    }
    if let Some(home)=env::var_os("USERPROFILE"){
        let d=PathBuf::from(home).join("Downloads");
        dirs.push(d.clone());
        if files::directory(&d).unwrap_or(false){
            if let Ok(entries)=fs::read_dir(d){
                for e in entries.flatten().take(4096){
                    let n=e.file_name().to_string_lossy().to_lowercase();
                    if n.split(['-','_',' ','.']).next().is_some_and(|base|matches!(base,"es"|"everything")){
                        dirs.push(e.path())
                    }
                }
            }
        }
    }
    dirs.into_iter().map(|d|d.join(name)).find(|p|exe(p,name))
}
pub(super) fn candidate()->Option<PathBuf>{
    saved().or_else(||download::path().ok().filter(|p|exe(p,"es.exe"))).or_else(||find("es.exe"))
}
pub(super) fn running()->Option<bool>{
    if !cfg!(windows){return Some(false)}
    let p=PathBuf::from(env::var_os("SystemRoot")?).join("System32/tasklist.exe");
    if !exe(&p,"tasklist.exe"){return None}
    let o=command(&p).args(["/FI","IMAGENAME eq Everything.exe","/FI","SESSION ne 0","/FO","CSV","/NH"])
        .output().ok()?;
    if !o.status.success(){return None}
    Some(String::from_utf8_lossy(&o.stdout).lines().any(|v|v.to_ascii_lowercase().starts_with("\"everything.exe\",")))
}
pub(super) fn add(v:&mut V){
    let state=running();
    let p=if state==Some(true){candidate()}else{None};
    v["desktop"]=json!({"running":state,"executable":find("Everything.exe").unwrap_or_default()});
    v["canDownload"]=json!(state==Some(true)&&p.is_none()&&download::build().is_some());
    v["candidate"]=json!(p.unwrap_or_default());
}

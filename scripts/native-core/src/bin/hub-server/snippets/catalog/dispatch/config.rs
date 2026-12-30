use super::*;
pub fn validate(root:&Path)->R<()>{
    if root.parent().is_none(){return Err(BAD)}
    files::directory(root).map_err(|_|IO)?;
    Ok(())
}
pub fn init(root:&Path)->R<()>{
    for sub in ["","skills","harness","harness/rules","mcp"]{
        files::ensure(&root.join(sub)).map_err(|_|IO)?
    }
    Ok(())
}
pub fn select(b:&V,token:&str)->R<V>{
    let target=files::absolute(s(b,"vaultDir").trim()).map_err(|_|BAD)?;
    validate(&target)?;
    if !files::directory(&target).map_err(|_|IO)?{return Err(MISS)}
    let data=state::read(&target,token)?;
    let _guard=crate::settings::IO.lock().map_err(|_|IO)?;
    let (f,mut cfg)=object("config.json")?;
    cfg["vaultDir"]=json!(target);
    f.save(&cfg)?;
    Ok(json!({"ok":true,"state":data}))
}
#[cfg(windows)]
pub fn open(dir:&Path)->R<V>{
    if !files::directory(dir).map_err(|_|IO)?{return Err(MISS)}
    let win=std::env::var_os("SystemRoot").map(PathBuf::from).filter(|p|p.is_absolute()).ok_or(IO)?;
    std::process::Command::new(win.join("explorer.exe")).arg(dir)
        .stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null()).spawn().map_err(|_|IO)?;
    Ok(json!({"ok":true,"dir":dir}))
}
#[cfg(not(windows))]
pub fn open(_dir:&Path)->R<V>{Err(PENDING)}

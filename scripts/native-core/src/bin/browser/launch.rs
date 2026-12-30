use super::*;
use std::{env,process::{Command,Stdio}};
pub fn executable()->Option<PathBuf>{
    let root=PathBuf::from(env::var_os("LOCALAPPDATA")?).join("ms-playwright");
    let mut candidates=vec![];
    if let Ok(iter)=fs::read_dir(root){
        for d in iter.flatten(){
            let name=d.file_name();
            let Some(v)=name.to_str().and_then(|s|s.strip_prefix("chromium_headless_shell-"))
                .and_then(|s|s.parse::<u32>().ok())else{continue};
            let exe=d.path().join("chrome-headless-shell-win64/chrome-headless-shell.exe");
            if exe.is_file(){candidates.push((v,exe))}
        }
    }
    if let Some((_,exe))=candidates.into_iter().max(){return Some(exe)}
    ["ProgramFiles","ProgramFiles(x86)"].iter().filter_map(env::var_os).map(PathBuf::from)
        .flat_map(|dir|[dir.join("Microsoft/Edge/Application/msedge.exe"),dir.join("Google/Chrome/Application/chrome.exe")])
        .find(|p|p.is_file())
}
pub(super) async fn start()->Result<(Child,tempfile::TempDir,WebSocket)>{
    let exe=executable().ok_or("검증용 Chromium 또는 Edge가 필요합니다.")?;
    let profile=tempfile::Builder::new().prefix("hub-browser-").tempdir().map_err(|_|ERROR)?;
    let mut cmd=Command::new(exe);
    cmd.env_clear();
    for k in ["SystemRoot","WINDIR","TEMP","TMP","LOCALAPPDATA","APPDATA","USERPROFILE","ProgramFiles","ProgramFiles(x86)"]{
        if let Some(v)=env::var_os(k){cmd.env(k,v);}
    }
    cmd.current_dir(profile.path()).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
        .args(["--headless","--disable-gpu","--disable-extensions","--disable-background-networking",
            "--no-first-run","--no-default-browser-check","--disable-sync","--disable-component-update",
            "--no-proxy-server","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0"])
        .arg(format!("--user-data-dir={}",profile.path().display())).arg("about:blank");
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child=cmd.spawn().map_err(|_|ERROR)?;
    let active=profile.path().join("DevToolsActivePort");
    for _ in 0..200{
        if child.try_wait().map_err(|_|ERROR)?.is_some(){return Err(ERROR)}
        if let Some(ws)=super::wire::connect(&active).await{return Ok((child,profile,ws))}
        sleep(Duration::from_millis(50)).await;
    }
    let _=profile.keep();
    Err(TIME)
}

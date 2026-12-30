use super::*;
use std::{process::{Command,Stdio},os::windows::process::CommandExt,env,sync::LazyLock};
use regex::Regex;

static BLOCK:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)^(?:HUB_|CCD_|PS|DOTNET_|COMPLUS_|COR_|PYTHON|NODE_|APP_DIR$|PATH$|PATHEXT$|TEMP$|TMP$|SYSTEMROOT$|WINDIR$|COMSPEC$|HOME$|USERPROFILE$|APPDATA$|LOCALAPPDATA$)|SECRET|TOKEN|PASS|AUTH|KEY|CREDENTIAL|COOKIE|PRIVATE|SESSION|ACCOUNT"
).unwrap());
static TEMPLATE:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\{\{([a-zA-Z0-9_.-]+)\}\}").unwrap());

pub(super) fn command(app:&V,cwd:&Path)->Result<Command,Fail>{
    let root=PathBuf::from(env::var_os("SystemRoot").ok_or_else(unavailable)?);
    if !root.is_absolute(){return Err(unavailable())}
    let system=root.join("System32");
    let shell=system.join("WindowsPowerShell/v1.0");
    let hub=env::current_dir().map_err(|_|unavailable())?;
    let mut cmd=Command::new(shell.join("powershell.exe"));
    cmd.creation_flags(0x08000000).current_dir(cwd)
        .args(["-NoProfile","-NonInteractive","-ExecutionPolicy","RemoteSigned","-File","setup.ps1"])
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
        .env_clear().env("SystemRoot",&root).env("WINDIR",&root)
        .env("Path",env::join_paths([&system,&shell]).map_err(|_|unavailable())?)
        .env("TEMP",cwd).env("TMP",cwd)
        .env("PYTHONUTF8","1").env("PYTHONIOENCODING","utf-8")
        .env("HUB_DIR",&hub).env("HUB_APP_DIR",cwd).env("HUB_APP_ID",text(&app["id"]));
    for field in rows(&app["settings"]){
        let key=text(&field["key"]);
        if BLOCK.is_match(key)||matches!(text(&field["type"]),"secret"|"cli-account"){continue}
        let value=text(&app["env"][key]);
        let s=TEMPLATE.replace_all(value,|m:&regex::Captures|match &m[1]{
            "APP_DIR"=>cwd.to_string_lossy().into_owned(),
            "HUB_DIR"=>hub.to_string_lossy().into_owned(),
            _=>String::new()
        });
        cmd.env(key,s.as_ref());
    }
    Ok(cmd)
}

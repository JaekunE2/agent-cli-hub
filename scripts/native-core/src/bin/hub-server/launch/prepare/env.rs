use super::*;
pub(crate) fn variables(id:&str,kind:&str,account:&str,port:u16)->ResultV{
    let hub=std::env::current_dir().map_err(|_|invalid())?;
    let mut env=json!({
        "ACH_TERM_ID":id,"ACH_HUB_PARENT_TERM":id,"ACH_HOOK_PORT":port.to_string(),
        "HUB_DIR":hub,"ACH_HOOK_DIR":hub.join("data/hooks"),
        "TERM":"xterm-256color","FORCE_COLOR":"1"
    });
    for key in ["SystemRoot","WINDIR","COMSPEC","PATHEXT","PATH","TEMP","TMP","HOME","USERPROFILE",
        "LOCALAPPDATA","APPDATA","ProgramData","ProgramFiles","ProgramFiles(x86)","LANG","LC_ALL",
        "HOMEDRIVE","HOMEPATH","USERNAME","USERDOMAIN","PROCESSOR_ARCHITECTURE","NUMBER_OF_PROCESSORS",
        "PUBLIC","COMPUTERNAME","PSModulePath","CARGO_HOME","RUSTUP_HOME",
        "ANDROID_HOME","JAVA_HOME","PYTHONUTF8","SSL_CERT_FILE","GIT_SSH","SSH_AUTH_SOCK"]{
        if let Ok(v)=std::env::var(key){env[key]=json!(v)}
    }
    let path=std::env::var_os("PATH").unwrap_or_default();
    let mut dirs:Vec<_>=std::env::split_paths(&path).collect();
    if let Some(bin)=std::env::current_exe().ok().and_then(|exe|exe.parent().map(Path::to_owned))
        .filter(|dir|dir.join("ccd.exe").is_file()){
        dirs.retain(|p|p!=&bin);
        dirs.insert(0,bin);
    }
    #[cfg(windows)]
    if matches!(kind,"powershell"|"pwsh"|"cmd"|"gitbash"|"ubuntu"){
        crate::store::link::extend_shell_path(&mut dirs);
    }
    if let Ok(value)=std::env::join_paths(dirs){env["PATH"]=json!(value.to_string_lossy())}
    if kind=="claude"{env["CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION"]=json!("false")}
    if account.is_empty()||account=="default"{
        for name in ["CODEX_HOME","CLAUDE_CONFIG_DIR"]{
            if let Ok(v)=std::env::var(name){env[name]=json!(v)}
        }
    }
    crate::store::accounts::configure(kind,account,&mut env)?;
    Ok(env)
}

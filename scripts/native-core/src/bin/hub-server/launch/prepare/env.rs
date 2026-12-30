use super::*;
pub(crate) fn variables(id:&str,kind:&str,account:&str,port:u16)->ResultV{
    let mut env=json!({
        "ACH_TERM_ID":id,"ACH_HUB_PARENT_TERM":id,"ACH_HOOK_PORT":port.to_string(),
        "ACH_HOOK_DIR":std::env::current_dir().map_err(|_|invalid())?.join("data/hooks"),
        "TERM":"xterm-256color","FORCE_COLOR":"1"
    });
    for key in ["SystemRoot","WINDIR","COMSPEC","PATHEXT","PATH","TEMP","TMP","HOME","USERPROFILE",
        "LOCALAPPDATA","APPDATA","ProgramData","ProgramFiles","ProgramFiles(x86)","LANG","LC_ALL",
        "HOMEDRIVE","HOMEPATH","USERNAME","USERDOMAIN","PROCESSOR_ARCHITECTURE","NUMBER_OF_PROCESSORS",
        "PUBLIC","COMPUTERNAME","PSModulePath","CARGO_HOME","RUSTUP_HOME",
        "ANDROID_HOME","JAVA_HOME","PYTHONUTF8","SSL_CERT_FILE","GIT_SSH","SSH_AUTH_SOCK"]{
        if let Ok(v)=std::env::var(key){env[key]=json!(v)}
    }
    if kind=="claude"{env["CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION"]=json!("false")}
    if account.is_empty()||account=="default"{
        for name in ["CODEX_HOME","CLAUDE_CONFIG_DIR"]{
            if let Ok(v)=std::env::var(name){env[name]=json!(v)}
        }
    }
    crate::store::accounts::configure(kind,account,&mut env)?;
    Ok(env)
}

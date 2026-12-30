use super::*;

pub(super) fn allowed(s:&str)->bool{
    if s.is_empty()||s.len()>255||s.starts_with('.')||s.ends_with(['.',' '])||
        s.contains([':','/','\\','<','>','"','|','?','*'])||s.chars().any(char::is_control){return false}
    let lower=s.to_ascii_lowercase();
    let stem=lower.split('.').next().unwrap_or_default();
    !(matches!(stem,"con"|"prn"|"aux"|"nul"|"conin$"|"conout$")||
        stem.starts_with("com")&&stem.len()==4||stem.starts_with("lpt")&&stem.len()==4||
        matches!(lower.as_str(),"config.json"|"auth.json"|"accounts.json"|"llm-tools"|"llm-rules.md"|
            "ssh"|"data"|"node_modules"|"dist"|"target"|"uploads"|"build")||
        ["password","secret","credential","token","id_rsa","id_ed25519"].iter().any(|k|lower.contains(*k))||
        [".db",".log",".zip",".tar",".gz",".env",".pem",".key",".pfx",".p12",".sqlite"].iter().any(|k|lower.ends_with(*k)))
}

pub(super) fn resolve(root:&Path,rel:&str)->Result<PathBuf>{
    if matches!(rel,""|"."){return Ok(root.to_owned())}
    if rel.len()>4096{return Err(BAD.into())}
    let mut path=root.to_owned();
    for part in rel.split(['/','\\']){
        if !allowed(part){return Err(BAD.into())}
        path.push(part)
    }
    Ok(path)
}

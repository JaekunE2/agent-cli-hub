use super::*;
pub(super) fn valid(n:&str)->bool{
    if n.is_empty()||n.ends_with([' ','.'])||n.chars().any(char::is_control)||n.contains([':', '/', '\\','*','?','"','<','>','|']){
        return false
    }
    let name=n.to_ascii_lowercase();
    let base=name.split('.').next().unwrap_or("").trim_end();
    !matches!(name.as_str(),".git"|".hub-trash"|".hub-worktrees"|"node_modules"|"target"|"dist"|"build"|".next"|
        "__pycache__"|".venv"|"venv"|".idea"|".vscode"|"coverage")&&
        !matches!(base,"con"|"prn"|"aux"|"nul"|"conin$"|"conout$")&&
        !base.strip_prefix("com").or_else(||base.strip_prefix("lpt")).is_some_and(|tail|
            tail.chars().count()==1&&"123456789¹²³".contains(tail))
}
pub(super) fn allowed(n:&str)->bool{
    crate::git_review::code_allowed(n)&&!n.contains('~')&&
        !matches!(n.to_ascii_lowercase().as_str(),".agent-cli-hub"|".codex"|".claude"|".gemini"|".config"|
        ".kube"|".docker"|".azure"|".netrc"|".pypirc"|".gitconfig"|"chbook.json"|".envrc")
}
pub(super) fn remote(p:&Path)->Result<()>{
    if p.parent().is_none()||p.components().any(|c|matches!(c,std::path::Component::Normal(v) if
        !allowed(&v.to_string_lossy())||v.to_string_lossy().eq_ignore_ascii_case(".git"))){return Err(denied())}
    for key in ["USERPROFILE","HOME","WINDIR","LOCALAPPDATA","APPDATA"]{
        if let Some(home)=std::env::var_os(key){
            let home=PathBuf::from(home);
            if home.starts_with(p){return Err(denied())}
        }
    }
    check_target(p)
}
pub(super) fn check_target(p:&Path)->Result<()>{
    let data=std::env::current_dir().map_err(|_|io())?.join("data");
    let path=p.to_string_lossy().to_lowercase().replace('\\',"/");
    let root=data.to_string_lossy().to_lowercase().replace('\\',"/");
    if path==root||path.starts_with(&(root+"/")){return Err(denied())}
    Ok(())
}

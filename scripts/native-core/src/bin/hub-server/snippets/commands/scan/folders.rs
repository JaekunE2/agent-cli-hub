use super::*;
pub fn linked(p:&Path,vault:&Path)->bool{
    files::directory(vault).unwrap_or(false) && p.canonicalize().is_ok_and(|v|vault.canonicalize().ok()==Some(v))
}
pub fn list(agent:&str,cwd:Option<&Path>)->Result<Vec<(PathBuf,bool)>,Fail>{
    let home=std::env::var_os(if cfg!(windows){"USERPROFILE"}else{"HOME"}).map(PathBuf::from)
        .filter(|p|p.is_absolute()).ok_or(IO)?;
    let configured=match agent{
        "codex"=>std::env::var_os("CODEX_HOME"),
        "claude"=>std::env::var_os("CLAUDE_CONFIG_DIR"),
        _=>None,
    };
    let root=configured.map(PathBuf::from).filter(|p|p.is_absolute())
        .unwrap_or_else(||home.join(if agent=="agy"{".gemini"}else if agent=="codex"{".codex"}else{".claude"}));
    let mut parents=vec![];
    if let Some(dir)=cwd.filter(|p|p.is_absolute() && files::directory(p).unwrap_or(false)){
        for p in dir.ancestors().take(40){
            parents.push(p);
            if p.join(".git").symlink_metadata().is_ok(){break}
        }
    }
    let mut out=vec![];
    if agent=="claude"{
        for key in ["skills","commands"]{
            out.push((root.join(key),key=="commands"));
            out.extend(parents.iter().rev().map(|p|(p.join(".claude").join(key),key=="commands")));
        }
    }else{
        if agent=="agy"{out.extend([(root.join("antigravity-cli/skills"),false),(root.join("skills"),false)])}
        out.extend(parents.iter().map(|p|(p.join(".agents/skills"),false)));
        if agent=="codex"{out.extend([(home.join(".agents/skills"),false),(root.join("skills"),false)])}
    }
    Ok(out)
}

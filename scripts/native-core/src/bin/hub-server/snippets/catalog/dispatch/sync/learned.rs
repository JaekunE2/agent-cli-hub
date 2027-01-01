use super::*;
mod access;
mod store;
use access::Vault;
pub(crate) use access::learning_vault;
#[cfg(test)] mod tests;

fn row(agent:&str,project:&str)->V{
    json!({"learnedProject":project,"enabled":true,"targets":[agent],"requiredMcps":[]})
}

pub(crate) fn learned_active(agent:&str,profile:Option<&Path>,slug:&str,content:&str,project:&str)->bool{
    let check=||->R<bool>{
        validate(slug,content,project,"")?;
        let _guard=WRITE.lock().map_err(|_|IO)?;
        Vault::current()?.active(&target(agent,profile)?,slug,content,&row(agent,project))
    };
    check().unwrap_or(false)
}

// Only a completed local task can select a profile and supply an approved binding.
pub(crate) fn install_learned(agent:&str,profile:Option<&Path>,slug:&str,content:&str,
    project:&str,token:&str,vault_binding:&str)->Result<bool,&'static str>{
    let apply=||->R<bool>{
        validate(slug,content,project,token)?;
        let _guard=WRITE.lock().map_err(|_|IO)?;
        Vault::current()?.install(&target(agent,profile)?,slug,content,row(agent,project),vault_binding)
    };
    apply().map_err(|(_,message)|message)
}

fn validate(slug:&str,body:&str,project:&str,token:&str)->R<()>{
    if project.len()!=64||!project.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())||
        !valid(slug)||!slug.starts_with("hub-")||slug.len()>49||
        !slug.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||c==b'-')||
        body.len()>262144||body.contains('\0')||crate::redaction::clean(body,token)!=body{return Err(BAD)}
    let info=frontmatter::parse(body);
    let mut lines=body.lines();
    if info.name!=slug||info.description.is_empty()||lines.next()!=Some("---")||
        !lines.next().is_some_and(|s|s.starts_with("name:"))||
        !lines.next().is_some_and(|s|s.starts_with("description:"))||
        lines.next()!=Some("---")||!lines.any(|s|!s.trim().is_empty()){return Err(BAD)}
    Ok(())
}

fn target(agent:&str,profile:Option<&Path>)->R<inspect::Profile>{
    let mut env=json!({});
    if let Some(path)=profile{
        let key=match agent{"codex"=>"CODEX_HOME","claude"=>"CLAUDE_CONFIG_DIR",_=>return Err(BAD)};
        let path=files::absolute(path.to_str().ok_or(BAD)?).map_err(|_|BAD)?;
        if !files::directory(&path).map_err(|_|IO)?{return Err(MISS)}
        env[key]=json!(path);
    }
    let mut p=inspect::Profile::for_env(agent,&env)?;
    // Antigravity may have only one of its three supported profile folders.
    let mut dirs=Vec::new();
    for dir in p.dirs{
        if files::directory(dir.parent().ok_or(IO)?).map_err(|_|IO)?{
            files::directory(&dir).map_err(|_|IO)?;
            dirs.push(dir)
        }
    }
    if dirs.is_empty(){return Err(MISS)}
    p.dirs=dirs;
    Ok(p)
}

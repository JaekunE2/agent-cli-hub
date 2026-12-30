use super::*;
pub(super) fn run(d:&str,q:&V,v:&V)->Result<V>{
    let a=text(&q["action"]);
    let name=text(&q["value"]);
    let conflicts=rows(v,"conflicts");
    let done=json!({"ok":true});
    if matches!(a,"ours"|"theirs"|"resolved"){
        let file=conflicts.iter().find(|r|r["name"]==name&&r["version"].is_string()&&r["version"]==q["version"]).ok_or(STALE)?;
        if a=="resolved"&&file["markers"]==true{return Err(INVALID_STATE)}
        if a!="resolved"{git(d,&["checkout",&format!("--{a}"),"--",name])?;}
        git(d,&["add","--",name])?;
        return Ok(done)
    }
    let result=match a{
        "abort" if v["rebase"]==true=>git(d,&["rebase","--abort"]),
        "continue" if v["rebase"]==true&&conflicts.is_empty()=>git(d,&["-c","core.editor=true","rebase","--continue"]),
        "rebase" if v["rebase"]==false&&v["dirty"]==false&&v["occupied"]==false&&
            v["branch"]!=""&&v["branch"]!=name&&rows(v,"local").iter().any(|n|n==name)=>
            git(d,&["rebase","--no-autostash","--no-update-refs","--rebase-merges",&format!("refs/heads/{name}")]),
        _=>return Err(INVALID_STATE)
    };
    match result{
        Ok(_)=>Ok(done),
        Err(_) if a!="abort"&&!conflict::list(d)?.is_empty()=>Ok(json!({"ok":true,"paused":true})),
        Err(e)=>Err(e)
    }
}

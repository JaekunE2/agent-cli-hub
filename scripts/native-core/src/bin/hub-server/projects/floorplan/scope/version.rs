use super::*;
pub(super) fn resolve(out:&mut Target,p:&V,number:&str,write:bool)->Check<()>{
    if number.len()>32||number.split('.').count()!=3||
        number.split('.').any(|v|v.is_empty()||!v.bytes().all(|b|b.is_ascii_digit())){return Err(invalid())}
    let v=rows(&p["versions"]).iter().find(|i|i["number"]==number).ok_or_else(missing)?;
    let workspace=s(&v["workspace"]);
    let snap=s(&v["snapshotId"]);
    if !workspace.is_empty()||!snap.is_empty(){
        let dir=if !workspace.is_empty(){files::absolute(workspace).map_err(|_|invalid())?}
        else{
            let safe=|s:&str|!s.is_empty()&&s.len()<=80&&s.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'||c==b'_');
            if write||!safe(s(&p["id"]))||!safe(snap){return Err(denied())}
            plan::snapshot::root()?.join("snapshots").join(s(&p["id"])).join(number).join(snap)
        };
        if dir.parent().is_none()||!files::directory(&dir).unwrap_or(false){return Err(missing())}
        out.display=dir.to_string_lossy().into_owned();
        out.dir=dir;
        return Ok(())
    }
    let commit=[s(&v["completedCommit"]),s(&v["baseCommit"])].into_iter().find(|s|!s.is_empty()).ok_or_else(missing)?;
    if write||!edit::run::review::integrate::repository::commit(commit){return Err(denied())}
    let temp=scan::historical(&out.display,commit)?;
    out.display=format!("{} @ {}",out.display,&commit[..12]);
    out.rev=commit.into();
    out.dir=temp.path().to_owned();
    out._temp=Some(temp);
    Ok(())
}

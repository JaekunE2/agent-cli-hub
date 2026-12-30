use super::*;
pub(super) fn apply(p:&mut V,b:&V)->Result<bool>{
    let number=text(&b["finalizeVersion"]);
    paths::number(number)?;
    let index=rows(&p["versions"]).iter().position(|v|v["number"]==number).ok_or_else(invalid)?;
    let v=&p["versions"][index];
    if !text(&v["completedCommit"]).is_empty(){return Ok(false)}
    if !text(&v["snapshotId"]).is_empty(){return Err(invalid())}
    let mut tasks=rows(&p["tasks"]).iter().filter(|t|t["version"]==number).peekable();
    if tasks.peek().is_none()||tasks.any(|t|t["stage"]!="done"){
        return Err(fail(StatusCode::CONFLICT,"버전에 속한 작업을 모두 완료하세요."))
    }
    let cwd=text(&p["cwd"]);
    let head=crate::projects::git::head(cwd).ok_or_else(io)?;
    if b.get("expectedHead").is_some_and(|v|*v!=head){return Err(stale())}
    let base=text(&v["baseCommit"]);
    if !base.is_empty()&&!repository::includes(cwd,base,&head)?{return Err(stale())}
    if repository::changed(p,&head)?{
        return Err(fail(StatusCode::CONFLICT,"변경 사항을 커밋한 후 버전을 확정하세요."))
    }
    if crate::projects::git::head(cwd).as_deref()!=Some(head.as_str()){return Err(stale())}
    p["versions"][index]["completedCommit"]=json!(head);
    Ok(true)
}

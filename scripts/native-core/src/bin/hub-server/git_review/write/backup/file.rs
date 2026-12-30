use super::*;
pub(super) fn validate(v:&V,q:&V,d:&str)->Result<()>{
    let n=text(&q["file"]);
    if !valid_file(n)||!stats::allowed(n){return Err(DENIED)}
    let untracked=q["untracked"]==true;
    let item=rows(v,if untracked{"untracked"}else{"unstaged"}).iter().find(|r|r["path"]==n);
    if let Some(row)=item{
        if !row["seal"].is_string()||row["seal"]!=q["expectedFile"]||row["from"].is_string(){return Err(CHANGED)}
    }else if untracked||q["expectedFile"].is_string()||!rows(v,"staged").iter().any(|r|r["path"]==n&&r["from"].is_null()){return Err(CHANGED)}
    if !untracked{
        let entry=git(d,&["ls-tree","-z","HEAD","--",n])?;
        if !entry.starts_with("100644 blob ")&&!entry.starts_with("100755 blob "){return Err(INVALID)}
    }
    Ok(())
}
pub(super) fn run(idx:Index,scratch:&Index,q:&V,backup:&V)->Result<()>{
    let n=text(&q["file"]);
    if q["untracked"]==true{
        let path=format!("{}:{n}",text(&backup["treeSha"]));
        if scratch.run(&["rev-parse","--verify",&path])?!=idx.run(&["hash-object","--no-filters","--",n])?{return Err(CHANGED)}
        scratch.run(&["restore","--worktree","--source=HEAD","--",n])?;
        return Ok(())
    }
    idx.run(&["restore","--worktree","--staged","--source=HEAD","--",n])?;
    idx.publish()
}

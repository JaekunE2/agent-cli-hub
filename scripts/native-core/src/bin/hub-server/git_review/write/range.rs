use super::*;
use std::io::Write;
mod select;
mod reverse;
pub(super) fn apply(h:&Hub,dir:&str,s:&scope::Scope,q:&V)->Result<V>{
    let file=text(&q["file"]);
    if !valid_file(file){return Err(INVALID)}
    if !stats::allowed(file){return Err(DENIED)}
    let undo=match text(&q["action"]){"stage"=>false,"unstage"|"revert"=>true,_=>return Err(INVALID)};
    let unstage=q["action"]=="unstage";
    let idx=index::Index::reserve(dir)?;
    let verify=||{
        let view=changes::snapshot(dir,s,Some(file))?;
        guard::matches(&view,q)?;
        let item=edit::file(&view,q,unstage)?;
        if item["status"]!="M"||item["from"].is_string()||item["binary"]==true{return Err(INVALID)}
        Ok(())
    };
    verify()?;
    let raw=changes::diff(dir,s,&json!({"file":file,"staged":if unstage{"1"}else{"0"}}))?;
    if raw["version"]!=q["version"]||raw["truncated"]==true{return Err(CHANGED)}
    let patch=select::patch(text(&raw["diff"]),q,undo)?;
    let refresh=||{guard::refresh(h,s,dir,q)?;verify()};
    if q["action"]=="revert"{
        if s.remote&&Path::new(dir)!=Path::new(&s.cwd){return Err(DENIED)}
        let old=stats::bytes(dir,file)?;
        let new=reverse::worktree(&old,&patch)?;
        refresh()?;
        crate::code::git_edit(dir,file,&old,&new).ok_or(CHANGED)?;
    }else{
        let mut tmp=tempfile::NamedTempFile::new().map_err(|_|FAILED)?;
        tmp.write_all(patch.as_bytes()).map_err(|_|FAILED)?;
        let path=tmp.into_temp_path();
        let mut args=vec!["apply","--cached","--recount","--whitespace=nowarn"];
        if undo{args.push("--reverse")}
        args.push(path.to_str().ok_or(INVALID)?);
        idx.run(&args).map_err(|_|CHANGED)?;
        refresh()?;
        idx.publish()?;
    }
    Ok(json!({"ok":true,"file":file}))
}

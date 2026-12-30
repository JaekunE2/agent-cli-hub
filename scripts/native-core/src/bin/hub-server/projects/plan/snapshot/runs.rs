use super::*;
mod finish;
pub(in crate::projects) use finish::{fetch,complete};
pub(in crate::projects) type Pending=Vec<(String,tempfile::TempDir)>;

pub(super) fn git_managed(dir:&Path)->Result<bool>{
    let Some(root)=dir.ancestors().find(|d|d.join(".git").symlink_metadata().is_ok())else{return Ok(false)};
    if dir==root{return Ok(true)}
    let Ok(relative)=dir.strip_prefix(root)else{return Err(invalid())};
    let mut cmd=git_command(root.to_str().ok_or_else(invalid)?).ok_or_else(io)?;
    match cmd.args(["check-ignore","--quiet","--"]).arg(relative).status(){
        Ok(v)=>match v.code(){Some(0)=>Ok(false),Some(1)=>Ok(true),_=>Err(io())},
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(true),
        _=>Err(io())
    }
}
fn capture(project:&V,id:&str,dir:&Path,name:&str)->Result<tempfile::TempDir>{
    if dir.parent().is_none()||std::env::current_dir().map_err(|_|io())?.starts_with(dir){
        return Err(invalid())
    }
    let stage=paths::prepare(&root()?,text(&project["id"]),id,"snapshots",dir,name)?;
    copy::copy(dir,stage.path(),true)?;
    Ok(stage)
}
pub(in crate::projects) fn start(p:&V,t:&V,cwd:&str,id:&str)->Result<(V,Option<tempfile::TempDir>)>{
    let dir=files::absolute(cwd).map_err(|_|invalid())?;
    if git_managed(&dir)?{return Ok((V::Null,None))}
    let current=rows(&p["fileRuns"]).iter().find(|r|r["id"]==t["lastRun"]["fileRunId"]&&r["taskId"]==t["id"]);
    if let Some(v)=current.filter(|v|v["finishedAt"].is_null()){
        if v["completingAt"].is_number(){return Err(stale())}
        if t["stage"]=="doing"&&v["cwd"]==cwd{
            let (start,_)=run_folder(&root()?,p,&json!({"id":v["id"],"phase":"start"}))?;
            if !files::directory(Path::new(&start)).map_err(|_|io())?{return Err(stale())}
            return Ok((v.clone(),None))
        }
    }
    // A sibling CLI may finish writing while the two inventories are being compared.
    // Redo one complete, discarded snapshot before reserving any launch.
    let stage=match capture(p,id,&dir,"start"){
        Err((StatusCode::CONFLICT,_))=>capture(p,id,&dir,"start")?,
        result=>result?,
    };
    let run=json!({"id":id,"cwd":cwd,"preparedAt":crate::usage::millis(),"taskId":t["id"],"title":t["title"]});
    Ok((run,Some(stage)))
}

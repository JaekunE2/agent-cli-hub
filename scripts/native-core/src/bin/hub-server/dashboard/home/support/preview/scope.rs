use super::*;
use std::{fs,io::ErrorKind,path::Path,process::{Command,Stdio}};
mod session;

pub(super) struct Scope{pub dir:PathBuf,pub keys:Vec<String>,pub session:Option<(String,String)>}
fn single(dir:String,key:V)->Result<Scope>{Ok(Scope{dir:dir.into(),keys:vec![hash(key)],session:None})}
fn normalize(path:PathBuf)->Result<String>{
    let path=path.canonicalize().map_err(|_|MISSING)?;
    let s=path.to_str().ok_or(IO)?;
    #[cfg(windows)]
    if let Some(p)=s.strip_prefix(r"\\?\UNC\"){return Ok(format!(r"\\{p}"))}
    Ok(s.strip_prefix(r"\\?\").unwrap_or(s).to_owned())
}
fn root(cwd:&V)->Result<String>{
    let path=PathBuf::from(text(cwd));
    if !path.is_absolute()||!path.is_dir(){return Err(MISSING)}
    normalize(path)
}
fn is_reparse(meta:&fs::Metadata)->bool{
    if meta.file_type().is_symlink(){return true}
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes()&0x0400!=0{return true}
    }
    false
}
fn is_internal_worktree(path:&Path)->bool{
    path.components().any(|c|c.as_os_str().to_str().is_some_and(|s|s.eq_ignore_ascii_case(".hub-worktrees")))
}
fn is_commit(s:&str)->bool{
    matches!(s.len(),40|64)&&s.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase())
}
fn git_run(cwd:&Path,args:&[&str])->Result<String>{
    let mut cmd=Command::new("git");
    cmd.current_dir(cwd).args(args).env("LC_ALL","C").stdin(Stdio::null());
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let out=cmd.output().map_err(|_|IO)?;
    if !out.status.success(){return Err(BAD)}
    Ok(String::from_utf8(out.stdout).map_err(|_|IO)?.trim().to_owned())
}
pub(super) fn isolate(dir:&Path)->Result<V>{
    let dir_norm=PathBuf::from(normalize(dir.to_path_buf())?);
    if !dir_norm.is_dir(){return Err(MISSING)}
    let top=git_run(&dir_norm,&["rev-parse","--show-toplevel"])?;
    let commit=git_run(&dir_norm,&["rev-parse","HEAD"])?;
    if !is_commit(&commit){return Err(BAD)}
    let repo=PathBuf::from(normalize(PathBuf::from(top))?);
    if is_internal_worktree(&repo){return Err(CONFLICT)}
    let git_meta=fs::symlink_metadata(repo.join(".git")).map_err(|_|BAD)?;
    if is_reparse(&git_meta)||(!git_meta.is_dir()&&!git_meta.is_file()){return Err(BAD)}
    let parent=repo.join(".hub-worktrees");
    match fs::symlink_metadata(&parent){
        Ok(meta)=>{if is_reparse(&meta)||!meta.is_dir(){return Err(CONFLICT)}}
        Err(e) if e.kind()==ErrorKind::NotFound=>{fs::create_dir(&parent).map_err(|_|IO)?;}
        Err(_)=>return Err(IO)
    }
    let parent_meta=fs::symlink_metadata(&parent).map_err(|_|IO)?;
    if is_reparse(&parent_meta)||!parent_meta.is_dir(){return Err(CONFLICT)}
    let parent_norm=normalize(parent.clone())?;
    let parent_str=parent.to_str().ok_or(IO)?;
    #[cfg(windows)]
    if !parent_norm.eq_ignore_ascii_case(parent_str){return Err(CONFLICT)}
    #[cfg(not(windows))]
    if parent_norm!=parent_str{return Err(CONFLICT)}
    let mut rnd=[0u8;4];
    getrandom::fill(&mut rnd).map_err(|_|IO)?;
    let id=crate::hex(&rnd);
    let branch=format!("hub-task/{id}");
    let dest=parent.join(format!("task-{id}"));
    match fs::symlink_metadata(&dest){
        Err(e) if e.kind()==ErrorKind::NotFound=>{},
        Ok(_)=>return Err(CONFLICT),
        Err(_)=>return Err(IO)
    }
    let dest_str=dest.to_str().ok_or(IO)?;
    git_run(&repo,&["worktree","add","-b",&branch,dest_str,"HEAD"])?;
    if git_run(&dest,&["rev-parse","HEAD"])?!=commit{return Err(CONFLICT)}
    let rel=dir_norm.strip_prefix(&repo).map_err(|_|BAD)?;
    let cwd=if rel.as_os_str().is_empty(){dest}else{dest.join(rel)};
    if !cwd.is_dir(){return Err(BAD)}
    Ok(json!({"cwd":cwd,"commit":commit,"branch":branch}))
}
fn find<'a>(list:&'a V,key:&V)->Result<&'a V>{
    if text(key).is_empty(){return Err(BAD)}
    rows(list).iter().find(|x|x["id"]==*key).ok_or(MISSING)
}
pub(super) fn resolve(b:&V,terms:&[V])->Result<Scope>{
    if !text(&b["candidate"]).is_empty()&&b["project"].is_null()&&b["task"].is_null(){
        let (base,dir)=crate::projects::candidate_chat_directory(b,terms).ok_or(MISSING)?;
        let key=json!([base,b["term"],b["startedAt"],b["sid"],null,null,b["candidate"]]);
        return Ok(Scope{dir,keys:vec![hash(key)],session:None})
    }
    if !b["candidate"].is_null()&&(!b["candidate"].is_string()||text(&b["candidate"]).is_empty()||
        !b["project"].is_string()||!b["task"].is_string()||
        ["sid","term","appId","scheduleRunId","startedAt"].iter().any(|k|!b[*k].is_null())){return Err(BAD)}
    if b["appId"].is_string(){
        if ["sid","term","project","task","scheduleRunId"].iter().any(|k|!b[k].is_null()){return Err(BAD)}
        let d=policy::load("data/apps.json").ok_or(IO)?;
        let app=find(if d.is_array(){&*d}else{&d["apps"]},&b["appId"])?;
        let dir=root(&app["cwd"])?;
        return single(dir.clone(),json!([dir,"app",b["appId"]]))
    }
    if b["scheduleRunId"].is_string(){
        let d=crate::schedule_read::load().ok_or(IO)?;
        let r=find(&d["runs"],&b["scheduleRunId"])?;
        let sid=text(&b["sid"]);
        if sid.is_empty()||r["sessionId"]!=sid||r["finishedAt"].is_null()||
            policy::read().ok_or(IO)?.hidden.contains(sid){return Err(MISSING)}
        if !matches!(text(&r["status"]),"succeeded"|"failed"|"interrupted"|"cancelled")||
            !r["finishedAt"].is_string(){return Err(MISSING)}
        let target=&r["targetSnapshot"];
        let dir=root(target.get("primaryCwd").unwrap_or(&target["cwd"]))?;
        return single(dir.clone(),json!([dir,"schedule",sid,r["id"]]))
    }
    if b["project"].is_string(){
        let d=policy::load("data/projects.json").ok_or(IO)?;
        let p=find(if d.is_array(){&*d}else{&d["projects"]},&b["project"])?;
        let t=find(&p["tasks"],&b["task"])?;
        let ver=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]&&!text(&v["snapshotId"]).is_empty());
        let cwd=if !text(&t["worktreePath"]).is_empty(){&t["worktreePath"]}else{ver.map_or(&p["cwd"],|v|&v["workspace"])};
        let dir=root(cwd)?;
        let mut s=single(dir.clone(),json!([dir,"","",null,p["id"],t["id"],b["candidate"]]))?;
        if !b["candidate"].is_null(){
            s.dir=crate::projects::candidate_directory(b).ok_or(MISSING)?;
        }
        return Ok(s)
    }
    session::keys(b,terms)
}
pub(super) async fn checked(b:&V,terms:&[V])->Result<Scope>{
    let (b,terms)=(b.clone(),terms.to_vec());
    tokio::task::spawn_blocking(move||resolve(&b,&terms)).await.map_err(|_|IO)?
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn isolate_creates_worktree_for_subdir(){
        let temp=tempfile::tempdir().unwrap();
        let repo=PathBuf::from(normalize(temp.path().to_path_buf()).unwrap());
        let subdir=repo.join("sub").join("nested");
        fs::create_dir_all(&subdir).unwrap();
        fs::write(subdir.join("hello.txt"),"hi").unwrap();
        git_run(&repo,&["init"]).unwrap();
        git_run(&repo,&["config","user.email","test@example.com"]).unwrap();
        git_run(&repo,&["config","user.name","Test"]).unwrap();
        git_run(&repo,&["add","."]).unwrap();
        git_run(&repo,&["commit","-m","init"]).unwrap();
        let commit=git_run(&repo,&["rev-parse","HEAD"]).unwrap();

        let out=isolate(&subdir).unwrap();
        let branch=out["branch"].as_str().unwrap();
        let id=branch.strip_prefix("hub-task/").unwrap();
        assert_eq!(id.len(),8);
        assert!(id.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase()));
        assert_eq!(out["commit"].as_str().unwrap(),commit);

        let wt_dir=repo.join(".hub-worktrees").join(format!("task-{id}"));
        let cwd=PathBuf::from(out["cwd"].as_str().unwrap());
        assert_eq!(cwd,wt_dir.join("sub").join("nested"));
        assert!(cwd.is_dir());
        assert!(cwd.join("hello.txt").is_file());
        assert!(isolate(&cwd).is_err());

        git_run(&repo,&["worktree","remove","--force",wt_dir.to_str().unwrap()]).unwrap();
        git_run(&repo,&["branch","-D",branch]).unwrap();
        assert!(!wt_dir.exists());
    }
}

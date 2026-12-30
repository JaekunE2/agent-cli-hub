use super::*;

struct Backup(Option<tempfile::TempDir>);
impl Drop for Backup{
    fn drop(&mut self){
        // Never let cleanup remove a previous installation, even on unwinding.
        if let Some(tmp)=self.0.take(){
            if tmp.path().join("previous").try_exists().unwrap_or(true){let _=tmp.keep();}
        }
    }
}
fn exists(path:&Path)->Result<bool,Fail>{files::directory(path).map_err(|_|conflict())}
fn move_owned(src:&Path,dst:&Path,owner:&str)->Result<(),Fail>{
    if !exists(src)?||!owned(src,owner)||exists(dst)?{return Err(conflict())}
    fs::rename(src,dst).map_err(|_|conflict())
}
pub(super) fn swap(tmp:tempfile::TempDir,before:Option<PathBuf>,after:Option<PathBuf>,owner:&str,
    commit:impl FnOnce()->Result<(),Fail>)->Result<(),Fail>{
    let candidate=tmp.path().join("candidate");
    let previous=tmp.path().join("previous");
    let _backup=Backup(Some(tmp));
    if let Some(dst)=&after{
        if exists(dst)?&&before.as_ref()!=Some(dst){
            return Err(bad("이미 같은 ID의 로컬 플러그인이 있습니다."))
        }
    }
    let mut moved=None;
    if let Some(old)=&before{
        if exists(old)?{
            move_owned(old,&previous,owner)?;
            moved=Some(old);
        }
    }
    let mut active=None;
    let result=(||{
        if let Some(dst)=&after{
            move_owned(&candidate,dst,owner)?;
            active=Some(dst);
        }
        commit()
    })();
    if let Err(e)=result{
        if let Some(now)=active{move_owned(now,&candidate,owner)?}
        if let Some(old)=moved{move_owned(&previous,old,owner)?}
        return Err(e)
    }
    Ok(())
}

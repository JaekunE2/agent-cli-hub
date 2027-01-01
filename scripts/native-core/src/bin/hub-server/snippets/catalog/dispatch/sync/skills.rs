use super::*;
#[derive(Default)]
pub(super) struct Undo(Vec<(PathBuf,PathBuf,bool)>);

fn link_dir(target:&Path,link:&Path)->R<()>{
    #[cfg(windows)]
    std::os::windows::fs::symlink_dir(target,link).map_err(|_|IO)?;
    #[cfg(unix)]
    std::os::unix::fs::symlink(target,link).map_err(|_|IO)?;
    Ok(())
}
fn unlink(path:&Path,target:&Path)->R<()>{
    if !path.symlink_metadata().is_ok_and(|m|m.is_symlink())||fs::read_link(path).ok().as_deref()!=Some(target){return Err(STALE)}
    #[cfg(windows)]
    fs::remove_dir(path).map_err(|_|IO)?;
    #[cfg(unix)]
    fs::remove_file(path).map_err(|_|IO)?;
    Ok(())
}
impl Undo{
    pub(super) fn restore(self)->R<()>{
        let mut result=Ok(());
        for (path,target,created) in self.0.into_iter().rev(){
            let r=if created{unlink(&path,&target)}else{link_dir(&target,&path)};
            if r.is_err(){result=r}
        }
        result
    }
}

pub(super) fn reconcile(root:&Path,p:&inspect::Profile,n:&str,on:bool,undo:&mut Undo)->R<usize>{
    let dest=root.join("skills").join(n);
    if !files::directory(&dest).map_err(|_|IO)?&&on{return Err(IO)}
    let mut changed=0;
    for dir in &p.dirs{
        if !files::directory(dir).map_err(|_|IO)?{
            if !on{continue}
            files::ensure(dir).map_err(|_|IO)?;
        }
        let link=dir.join(n);
        let state=inspect::slot(&link,&dest);
        let dangling=state=="otherLink"&&!on&&fs::read_link(&link).is_ok_and(|target|target==dest);
        match state{
            "empty" if on=>{
                link_dir(&dest,&link)?;
                undo.0.push((link,dest.clone(),true));
                changed+=1
            }
            "linked"|"otherLink" if !on&&(state=="linked"||dangling)=>{
                let target=fs::read_link(&link).map_err(|_|IO)?;
                unlink(&link,&target)?;
                undo.0.push((link,target,false));
            }
            "conflict"|"otherLink" if on=>return Err(STALE),
            _=>()
        }
    }
    Ok(changed)
}

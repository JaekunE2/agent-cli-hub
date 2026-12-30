use super::*;
pub fn reconcile(root:&Path,p:&inspect::Profile,n:&str,on:bool)->R<usize>{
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
                #[cfg(windows)]
                std::os::windows::fs::symlink_dir(&dest,&link).map_err(|_|IO)?;
                #[cfg(unix)]
                std::os::unix::fs::symlink(&dest,&link).map_err(|_|IO)?;
                changed+=1
            }
            "linked"|"otherLink" if !on&&(state=="linked"||dangling)=>{
                if !link.symlink_metadata().is_ok_and(|m|m.is_symlink()){return Err(IO)}
                #[cfg(windows)]
                fs::remove_dir(&link).map_err(|_|IO)?;
                #[cfg(unix)]
                fs::remove_file(&link).map_err(|_|IO)?;
            }
            "conflict"|"otherLink" if on=>return Err(STALE),
            _=>()
        }
    }
    Ok(changed)
}

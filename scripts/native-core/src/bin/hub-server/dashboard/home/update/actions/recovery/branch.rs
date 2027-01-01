use super::*;

fn attach(root:&Path,branch:&str,old:&str)->Result<(),&'static str>{
    let name=format!("refs/heads/{branch}");
    if branch.starts_with('-') || git_trimmed(root,&["rev-parse","--verify",&name])!=old {return Err(CHANGED)}
    git_run(root,&["checkout","--no-guess","--no-overwrite-ignore",branch]).map_err(|_|CHANGED)?;
    Ok(())
}

pub(super) fn restore(root:&Path,rb:&V,local:&V,audit:&V)->Result<(),&'static str>{
    let old=text(&rb["commit"]);
    let now=text(&local["fullCommit"]);
    let from=text(&local["branch"]);
    let branch=text(&rb["branch"]);
    let original=if branch.is_empty(){"HEAD"}else{branch};
    let expected=text(&rb["applied"]);
    let legacy=text(&audit["afterCommit"]);
    let ff=rb["fastForward"].as_bool().unwrap_or(audit["usedFastForward"]==true);
    if !oid(old) || !identity(root,now,from){return Err(CHANGED)}
    if now==old && from==original{return Ok(())}
    let resume=ff && now==old && from=="HEAD" && rb["restoring"]==true;
    if !resume {
        if expected.is_empty(){
            if audit["stage"]!="apply" || legacy.len()<7 || !now.starts_with(legacy){return Err(CHANGED)}
        }else if expected!=now{return Err(CHANGED)}
        if (ff && (from!=original || branch.is_empty() ||
            git_run(root,&["merge-base","--is-ancestor",old,now]).is_err())) || (!ff && from!="HEAD"){
            return Err(CHANGED)
        }
        if !ff && !branch.is_empty(){return attach(root,branch,old)}
        git_run(root,&["checkout","--detach","--no-overwrite-ignore",old]).map_err(|_|CHANGED)?;
    }
    if !identity(root,old,"HEAD"){return Err(CHANGED)}
    if ff {
        let name=format!("refs/heads/{branch}");
        let target=if resume{expected}else{now};
        if branch.is_empty() || !oid(target){return Err(CHANGED)}
        // A concurrent commit must never be removed from the branch.
        if !resume || git_trimmed(root,&["rev-parse","--verify",&name])!=old {
            git_run(root,&["update-ref","-m","hub update rollback",&name,old,target]).map_err(|_|CHANGED)?;
        }
        attach(root,branch,old)?;
    }
    Ok(())
}

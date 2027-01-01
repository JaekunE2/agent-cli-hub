use super::*;

pub(in super::super) fn rollback(root:&Path,rb:&V,local:&V,audit:&V,interrupted:bool)
    ->Result<(),&'static str>
{
    let _pin=crate::git_review::integration_lock().ok_or(CHANGED)?;
    let old=text(&rb["commit"]);
    let branch=text(&rb["branch"]);
    let original=if branch.is_empty(){"HEAD"}else{branch};
    if !dirty_files(root).is_empty(){
        if interrupted && identity(root,old,original) && stash::unchanged(root,rb){return Ok(())}
        return Err(CHANGED)
    }
    let saved=if interrupted && rb["stashMarker"].is_string(){
        Some(stash::find(root,rb)?)
    }else{None};
    if rb["fastForward"]==true && rb["applied"]==local["fullCommit"] && !branch.is_empty() &&
        identity(root,text(&rb["applied"]),branch) {
        let _guard=LOCK.lock().map_err(|_|ERR_IO)?;
        let key=if interrupted{"pendingUpdate"}else{"rollback"};
        let state=save_state_with_locked(|st|{
            if &st[key]==rb {st[key]["restoring"]=json!(true);}
        }).map_err(|_|ERR_IO)?;
        if state[key]["restoring"]!=true{return Err(CHANGED)}
    }
    branch::restore(root,rb,local,audit)?;
    if !identity(root,old,original){return Err(CHANGED)}
    if let Some(id)=saved {
        if !dirty_files(root).is_empty(){return Err(CHANGED)}
        git_run(root,&["stash","apply","--index",&id])
            .map_err(|_|"이전 버전으로 돌아왔습니다. 보관된 수정 사항의 충돌을 확인하세요.")?;
        if rb["beforeTree"].is_string() && !stash::unchanged(root,rb){return Err(CHANGED)}
    }
    Ok(())
}

use super::*;
pub(in super::super) fn install(root:&Path, local:&V, plan:&V) -> Result<(), &'static str> {
    let _pin=crate::git_review::integration_lock().ok_or(CHANGED)?;
    let from=text(&local["branch"]);
    let before=text(&plan["commit"]);
    let to=text(&plan["applied"]);
    if !identity(root,before,from) {return Err(CHANGED)}
    if let Some(msg)=plan["stashMarker"].as_str() {
        if !stash::unchanged(root,plan){return Err(CHANGED)}
        set_progress("stash",45,"수정사항을 임시 보관 중…",None,false);
        git_run(root,&["stash","push","-u","-m",msg]).map_err(|_|CHANGED)?;
        stash::find(root,plan)?;
    }
    if !identity(root,before,from) || !dirty_files(root).is_empty(){return Err(CHANGED)}
    set_progress("checkout",60,"소스 적용 중…",None,false);
    let ff=plan["fastForward"]==true;
    let change=if ff {
        git_run(root,&["merge","--ff-only","--no-overwrite-ignore",to])
    }else{
        git_run(root,&["checkout","--detach","--no-overwrite-ignore",to])
    };
    if change.is_err() || !identity(root,to,if ff {from}else{"HEAD"}) {
        return Err("버전 전환을 완료하지 못했습니다. 복구 정보를 확인하세요.")
    }
    Ok(())
}

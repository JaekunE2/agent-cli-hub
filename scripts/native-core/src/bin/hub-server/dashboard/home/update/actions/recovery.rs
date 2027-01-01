use super::*;
mod restore;
mod branch;
mod stash;
mod install;
pub(super) use install::install;
pub(super) use restore::rollback;

const CHANGED: &str = "브랜치나 변경 파일이 달라져 중단했습니다. 작업 상태를 다시 확인하세요.";
fn oid(s: &str) -> bool {
    matches!(s.len(),40|64) && s.bytes().all(|c|c.is_ascii_hexdigit())
}
fn identity(root: &Path, commit: &str, branch: &str) -> bool {
    oid(commit) && git_trimmed(root,&["rev-parse","HEAD"]) == commit &&
        git_trimmed(root,&["rev-parse","--abbrev-ref","HEAD"]) == branch
}

pub(super) fn prepare(root: &Path, local: &V, tag: &str, stash: bool) -> Result<V, &'static str> {
    let before=text(&local["fullCommit"]);
    let branch=text(&local["branch"]);
    if parse_semver(tag).is_none() || !compare_semver(tag,text(&local["version"])).is_gt() ||
        !identity(root,before,branch) { return Err(CHANGED) }
    set_progress("fetch",30,"릴리스 태그 확인 중…",None,false);
    let name=format!("refs/tags/{tag}");
    git_run(root,&["fetch","--no-tags","origin",&format!("{name}:{name}")])
        .map_err(|_|"지정된 릴리스 태그를 가져오지 못했습니다. 원격 저장소와 태그를 확인하세요.")?;
    let after=git_trimmed(root,&["rev-parse","--verify",&format!("{name}^{{commit}}")]);
    if !oid(&after) || after==before { return Err(CHANGED) }
    let files=git_run(root,&["diff","--no-renames","--name-only","-z",before,&after,"--"])
        .map_err(|_|CHANGED)?;
    if files.split('\0').any(protected) { return Err("사용자 데이터 경로가 포함된 업데이트는 적용할 수 없습니다.") }
    let ff=branch!="HEAD" && git_run(root,&["merge-base","--is-ancestor",before,&after]).is_ok();
    let marker=stash.then(||format!("hub-update-{}",chrono::Utc::now().timestamp_micros()));
    // A tracked state file would make saving the checkpoint itself a local edit.
    let before_tree=if stash {stash::snapshot(root,before)?}else{stash::protect_data(root)?; V::Null};
    let pending=json!({
        "commit":before,"branch":if branch=="HEAD"{""}else{branch},"tag":local["tag"],
        "version":local["displayVersion"],"savedAt":now_iso(),"applied":after,"fastForward":ff,
        "changedFiles":files.split('\0').filter(|s|!s.is_empty()).count(),
        "stashMarker":marker,"beforeTree":before_tree,"release":tag
    });
    let _guard=LOCK.lock().map_err(|_|ERR_IO)?;
    save_state_with_locked(|st|st["pendingUpdate"]=pending.clone()).map_err(|_|ERR_IO)?;
    Ok(pending)
}

fn protected(path:&str)->bool {
    let path=path.to_ascii_lowercase();
    let p=path.strip_prefix("hub/").unwrap_or(&path);
    matches!(p.split('/').next().unwrap_or(""),"data"|"uploads"|".token"|".import-lock"|"ui-prefs.json"
        |"config.json"|"session-groups.json"|"terms-state.json"|"favorites.json"|"account-prefs.json")
}

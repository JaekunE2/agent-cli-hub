use super::*;
mod scope;
pub(super) fn in_progress(t:&V)->bool{
    let run=&t["mergeRun"];
    !run.is_null()&&!run.as_object().is_some_and(|m|m.keys().all(|k|k=="queuedAt")&&run["queuedAt"].is_number())
}
fn busy(p:&V,t:&V)->bool{
    rows(&p["tasks"]).iter().any(|r|r["id"]!=t["id"]&&(r["reviewStatus"]=="merge-session"||
        text(&r["worktreePath"]).is_empty()&&(r["nativeLaunch"].is_object()||
        r["lastRun"].is_object()&&!r["lastRun"]["endedAt"].is_number())))
}
pub(super) fn preview(p:&V,t:&V)->Output{
    if !matches!(text(&t["stage"]),"merge"|"review")||!matches!(text(&t["reviewStatus"]),"merge-blocked"|"merge-pending")||
        t["nativeLaunch"].is_object()||t["scopeAlert"].is_object()||in_progress(t)||busy(p,t)||
        (t["lastRun"].is_object()&&!t["lastRun"]["endedAt"].is_number())||!auto::deps::ready(p,t)||
        ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0){return Err(deny(STALE))}
    let checks=evidence::checks::gate(p,t).ok_or_else(changed)?;
    if !verify::required(t)||checks["passed"]==false{return Err(conflict("검증 결과가 변경되었습니다. 다시 검토하세요."))}
    let target=scope::bound(p,t).ok_or_else(||conflict("검토를 통과한 커밋과 대상 브랜치를 확인하세요."))?;
    let dir=text(&p["cwd"]);
    let sha=text(&t["mergeCommit"]);
    let (current,branch)=repository::inspect(dir).filter(|v|v.1==target).ok_or_else(changed)?;
    let head=current.as_str();
    let ancestor=git(dir,&["merge-base",head,sha]).ok_or_else(changed)?;
    let common=ancestor.trim();
    if !repository::commit(common){return Err(changed())}
    let already=common==sha;
    let mut info=json!({"head":head,"commit":sha,"branch":branch,"already":already,
        "ready":false,"revision":p["revision"],"fileCount":0});
    if checks["passed"]==true{
        let jobs=rows(&checks["tests"]).iter().map(|r|r["id"].clone()).collect::<Vec<_>>();
        info["testCount"]=json!(jobs.len());
        info["checkIds"]=V::Array(jobs);
    }
    let reason=if !repository::clean(dir){"대상 폴더의 변경 사항을 먼저 확인하세요."}
        else if already{""}
        else if common!=head{
            info["common"]=json!(common);
            if paths::list(dir,common,sha,t).is_none(){"승인한 수정 경로 밖의 변경이 있습니다."}
            else if resolve::clean::preview(dir,t,&mut info).is_some(){""}
            else{"브랜치가 갈라져 자동으로 반영할 수 없습니다. Git에서 별도로 병합하세요."}
        }
        else if let Some(files)=paths::list(dir,head,sha,t){
            info["fileCount"]=json!(files.len());
            info["files"]=json!(files.iter().take(8).map(|f|f.chars().take(140).collect::<String>()).collect::<Vec<_>>());
            ""
        }else{"승인한 수정 경로 밖의 변경이 있거나 파일 목록을 확인할 수 없습니다."};
    info["ready"]=json!(reason.is_empty());
    info["reason"]=json!(reason);
    if repository::guard(dir,head).as_deref()!=Some(branch.as_str()){return Err(changed())}
    Ok(info)
}

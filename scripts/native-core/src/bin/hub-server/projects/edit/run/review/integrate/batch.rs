use super::*;
mod tree;
mod publish;
mod preflight;
pub(super) use publish::commit;
fn matches(base:&V,task:&V,p:&V,head:&V)->bool{
    task["version"]==base["version"]&&task["startBase"]["commit"]==*head&&
    !rows(&task["writePaths"]).is_empty()&&!task["scopeAlert"].is_object()&&
    task["startBase"]["ref"]==base["startBase"]["ref"]&&
    !task["nativeLaunch"].is_object()&&!check::in_progress(task)&&
    (!task["lastRun"].is_object()||task["lastRun"]["endedAt"].is_number())&&
    matches!(text(&task["stage"]),"merge"|"review")&&
    matches!(text(&task["reviewStatus"]),"merge-blocked"|"merge-pending")&&
    repository::commit(text(&task["mergeCommit"]))&&auto::deps::ready(p,task)
}
pub(super) fn candidates(p:&V,t:&V,v:&V)->V{
    if !matches(t,t,p,&v["head"]){return json!([])}
    V::Array(rows(&p["tasks"]).iter().filter(|r|r["id"]!=t["id"]&&r["mergeCommit"]!=t["mergeCommit"]&&
        matches(t,r,p,&v["head"])&&!scope::writes_overlap(t,r))
        .map(|r|view::pick(r,"id title mergeCommit")).collect())
}
pub(super) fn plan(p:&V,t:&V,ids:&V)->Output{
    let Some(selected)=ids.as_array()else{return check::preview(p,t)};
    let mut tasks:Vec<&V>=vec![];
    let mut files=vec![];
    let mut count=0u64;
    let mut batch=vec![];
    for id in selected{
        let mut found=rows(&p["tasks"]).iter().filter(|r|r["id"]==*id);
        let task=found.next().ok_or_else(changed)?;
        if found.next().is_some()||!matches(t,task,p,&t["startBase"]["commit"])||
            tasks.iter().any(|x|x["mergeCommit"]==task["mergeCommit"]||scope::writes_overlap(x,task)){
            return Err(conflict("같은 기준 커밋과 버전이며 수정 경로가 겹치지 않는 작업만 선택하세요."))
        }
        tasks.push(task);
    }
    let reports=preflight::inspect(p,&tasks)?;
    let mut v=reports.first().cloned().ok_or_else(changed)?;
    if tasks[0]["id"]!=t["id"]||v["head"]!=t["startBase"]["commit"]{return Err(changed())}
    for (task,next) in tasks.iter().zip(&reports){
        if next["head"]!=v["head"]||next["branch"]!=v["branch"]||next["ready"]!=true||
            next["already"]==true||next["fileCount"]==0{return Err(changed())}
        count+=next["fileCount"].as_u64().ok_or_else(changed)?;
        files.extend(rows(&next["files"]).iter().take(8-files.len()).cloned());
        batch.push(view::pick(task,"id title mergeCommit"));
    }
    let jobs=reports.iter().flat_map(|r|rows(&r["checkIds"]).iter().cloned()).collect::<Vec<_>>();
    if !jobs.is_empty(){v["testCount"]=json!(jobs.len());v["checkIds"]=V::Array(jobs)}
    v["batch"]=V::Array(batch);
    v["fileCount"]=json!(count);
    v["files"]=V::Array(files);
    v["mergeTaskIds"]=ids.clone();
    v["tree"]=json!(tree::compose(text(&p["cwd"]),&v,false).ok_or_else(changed)?);
    Ok(v)
}

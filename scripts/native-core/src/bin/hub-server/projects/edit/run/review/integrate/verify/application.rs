use super::*;
use crate::projects::details::verification as checks;
use crate::library::files;
use std::path::Path;

fn matching(source:&V,tmp:&Path)->bool{
    let path=text(&source["path"]);
    let root=Path::new(text(&source["workspace"]));
    let Some((_,version))=checks::candidate_check(root,path)else{return false};
    if version!=source["version"]||checks::test_digest(tmp,path).is_none(){return false}
    let read=|dir:&Path|files::read(&dir.join(path),2_000_000).ok().flatten()
        .and_then(|b|String::from_utf8(b).ok()).map(|s|s.replace("\r\n","\n"));
    read(root).is_some_and(|base|Some(base)==read(tmp))
}
pub(in super::super) fn run(h:&Hub,p:&V,v:&V,tip:&str)->Output{
    let started=now();
    let data=crate::history::policy::load("data/verification-runs.json").ok_or_else(changed)?;
    let folder=tempfile::Builder::new().prefix("hub-integration-").tempdir().map_err(|_|deny(IO))?;
    let root=folder.path();
    crate::projects::compare::integration_source(text(&p["cwd"]),tip,root)?;
    let mut done=HashSet::new();
    for id in rows(&v["checkIds"]){
        if *h.stop.borrow(){return Err(changed())}
        let job=rows(&data).iter().find(|r|r["id"]==*id&&r["project"]==p["id"]&&
            r["kind"]=="behavior"&&r["status"]=="pass"&&r.get("candidateId").is_none()).ok_or_else(changed)?;
        if !matching(job,root){return Err(conflict("통합 커밋의 테스트 파일이 검토 당시와 다릅니다. 다시 검증하세요."))}
        let path=text(&job["path"]);
        if !done.insert(path){continue}
        if !checks::candidate_test(root,path).is_some_and(|r|r["status"]=="pass"){
            return Err(conflict("검토한 동작 테스트가 통합 커밋에서 통과하지 않아 반영을 중단했습니다."))
        }
    }
    Ok(json!({"startedAt":started,"finishedAt":now(),"ran":true,"ok":true,"count":done.len(),"commit":tip}))
}

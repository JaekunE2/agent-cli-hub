use super::*;
use crate::projects::details::verification::contract::ReadOnlyReviewGate;

// Only inspect the applied branch, tree and trusted test record. Never execute
// a command from a card, rerun a test in the working copy or fix a failed merge.
pub(super) fn read(dir:&str,branch:&str,tip:&str,required:bool,result:&Option<V>)->V{
    let started=now();
    let mut gate=ReadOnlyReviewGate::new(true);
    if !repository::clean(dir){gate.record_blocker("대상 작업 폴더에 변경이 있습니다.")}
    if repository::guard(dir,tip).as_deref()!=Some(branch){
        gate.record_blocker("대상 브랜치 또는 반영된 커밋이 다릅니다.");
    }
    if required&&!result.as_ref().is_some_and(|r|r["ok"]==true&&r["ran"]==true&&r["commit"]==tip){
        gate.record_blocker("통합 테스트와 반영된 커밋이 일치하지 않습니다.");
    }
    let ok=!gate.can_mutate()&&gate.approve().is_ok()&&gate.can_proceed();
    json!({"startedAt":started,"finishedAt":now(),"ran":true,"ok":ok,"commit":tip,
        "readOnly":gate.read_only,"allowWrite":gate.allow_write,"blockers":gate.blockers})
}

#[cfg(test)]
#[test]
fn no_commit_can_pass_without_its_workspace(){
    let r=read("","main","abc",true,&None);
    assert_eq!(r["ok"],false);
    assert_eq!(r["readOnly"],true);
    assert_eq!(r["allowWrite"],false);
    assert_eq!(rows(&r["blockers"]).len(),3);
}

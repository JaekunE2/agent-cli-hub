use super::*;
pub(super) fn status(t:&V)->(&'static str,&'static str){
    let run=&t["lastRun"];
    let api=text(&run["apiState"]);
    let review=text(&t["reviewStatus"]);
    if t["stage"]=="done"{return ("done","완료 보고")}
    if run["cancelled"]==true||matches!(api,"cancelled"|"stopped")||review=="cancelled"{
        return ("cancelled","실행 취소")
    }
    if api=="uncertain"||t["unconfirmedLaunch"].is_object(){return ("delayed","전송 결과 확인 대기")}
    if review=="awaiting-input"||api=="waiting"{return ("delayed","사용자 입력 대기")}
    if review=="rejected"{return ("failed","검토 반려")}
    if t["launchBlock"].is_object(){return ("failed","실행 시작 실패")}
    if review=="merge-blocked"{return ("delayed","병합 확인 대기")}
    if review=="error"||api=="failed"{return ("failed","실행 또는 검증 실패")}
    if t["reviewPaused"]==true||t["dispatchWait"].is_object(){return ("delayed","작업 보류")}
    match text(&t["stage"]){
        "doing"=>("running","실행 중"),
        "review"|"merge"=>("review","검토 중"),
        _=>("planned","시작 전")
    }
}

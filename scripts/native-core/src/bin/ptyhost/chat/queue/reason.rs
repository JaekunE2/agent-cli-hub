use super::*;
pub(super) fn editable(t:&Term,r:&V)->bool{
    current(t,r)&&!scheduled::matches(t,r)&&r["state"]=="queued"&&r["sending"]!=true&&!t.meta["projectTask"].is_object()
        &&r["replyId"].is_null()&&!r["id"].as_str().is_some_and(|v|v.starts_with("project-"))
}
pub(super) fn blocked(t:&Term,r:&V,index:usize)->Option<&'static str>{
    if index>0{return Some("앞선 메시지 처리 후 전송")}
    if t.exited.is_some(){return Some("터미널이 종료되어 전송할 수 없습니다.")}
    if t.hibernate.is_some()||t.meta["hibernation"].is_object(){return Some("터미널 절전 해제 후 전송")}
    if t.meta["needsInput"]==true||t.meta["startupBlock"].as_str().is_some_and(|v|!v.is_empty())
        ||crate::approval::awaiting_input(t){
        return Some("터미널의 승인 또는 입력 필요")
    }
    if r["_draftAt"]==t.buf.end{return Some("터미널에 작성 중인 내용을 전송하거나 지우면 자동 전송")}
    if r["_projectWait"]==true{return Some("프로젝트 실행 한도 대기")}
    if r["afterTurn"]==true{
        if t.meta["turnActive"]==true||t.meta["status"]!="idle"{return Some("진행 중인 작업이 끝나면 전송")}
        if now().saturating_sub(t.write)<1000{return Some("직전 입력 반영 확인 중")}
    }
    None
}

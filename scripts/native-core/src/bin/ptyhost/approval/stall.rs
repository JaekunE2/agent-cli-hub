use super::*;
mod tail;
pub(super) use tail::{dirty,reason};

fn label(row:&V,signal:&str)->Option<(&'static str,&'static str,&'static str)>{
    if !row["exited"].is_null()||row["startupHandling"]==true||row["startupBlock"]=="hooks-running"{return None}
    let idle=row["status"]!="busy"&&row["turnActive"]!=true;
    let since=[&row["lastInputAt"],&row["startedAt"],&row["smartSubmission"]["at"]]
        .into_iter().filter_map(V::as_u64).max().unwrap_or(0).max(1);
    let stopped=row["turnStoppedAt"].as_u64().is_some_and(|at|at>=since)||
        row["turnAborted"]==true&&row["turnEndedAt"].as_u64().is_some_and(|at|at>=since);
    let input=row["needsInput"]==true;
    match row["startupBlock"].as_str(){
        Some("login")=>return Some(("auth","로그인 필요","CLI 계정 인증을 확인하세요.")),
        Some("hooks-menu")=>return Some(("hooks","훅 설정 확인 필요","프로젝트 훅 설정을 확인하세요.")),
        _=>()
    }
    match row["responseKind"].as_str(){
        Some("approval")=>return Some(("approval","승인 필요","명령 실행 승인을 기다리고 있습니다.")),
        Some("selection")=>return Some(("selection","선택 대기","터미널에서 옵션을 선택하세요.")),
        _=>()
    }
    if !(idle||input){return None}
    match signal{
        "auth"=>Some(("auth","로그인 필요","CLI 계정 인증을 확인하세요.")),
        "rate"=>Some(("rate_limit","사용량 제한","한도가 초기화된 뒤 다시 시도하세요.")),
        "context"=>Some(("context_full","컨텍스트 한도 근접","대화가 길어졌습니다. /compact 명령을 확인하세요.")),
        _ if idle&&stopped=>
            Some(("aborted","중단됨","직전 작업을 다시 이어갈 수 있습니다.")),
        "fail" if idle&&row["lastInputAt"].as_u64().unwrap_or(0)>0&&(input||row["unreadDone"]==true)=>
            Some(("test_fail","실행 실패 확인","실패한 테스트나 명령 출력을 확인하세요.")),
        _ if input=>Some(("input","입력 필요","사용자 응답을 기다리고 있습니다.")),
        _=>None,
    }
}
pub(crate) fn decorate(t:&Term,row:&mut V){
    if !eligible(t){return}
    let signal=if current(t){t.prompt.signal}else{""};
    if let Some((code,label,hint))=label(row,signal){row["stallReason"]=json!({"code":code,"label":label,"hint":hint})}
}
#[cfg(test)]mod tests;


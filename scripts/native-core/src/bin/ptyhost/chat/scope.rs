use super::*;
pub(super) fn gone()->Reply{
    (404,json!({"ok":false,"code":"TERMINAL_EXITED","delivery":"not-sent","error":"실행 중인 터미널을 찾을 수 없습니다."}))
}
pub(super) fn check(t:&Term,b:&V,op:&str)->Result<(),Reply>{
    if scalar(&b["expectedStartedAt"])!=Some(t.started.to_string()){return Err(stale())}
    if let Some(sid)=b.get("expectedSessionId"){
        if sid.as_str().is_none_or(str::is_empty)||*sid!=t.meta["sessionId"]{
            return Err(fail("SESSION_CHANGED","연결된 대화가 바뀌었습니다."))
        }
    }
    if op=="send"&&b.get("expectedApprovalId").is_some()&&!crate::approval::accepts(t,b){
        return Err(fail("APPROVAL_CHANGED","승인 요청이 바뀌었습니다. 터미널에서 다시 확인하세요."))
    }
    if op=="list"||op=="probe"||op=="change"&&b["action"]=="skip"{return Ok(())}
    if crate::launch::missing::detected(t){
        return Err(fail("CODEX_SOURCE_MISSING","Codex 분기의 원본 대화 파일을 찾을 수 없습니다."))
    }
    if t.exited.is_some()||t.process.is_none(){return Err(gone())}
    if t.hibernate.is_some()||!t.meta["hibernation"].is_null(){
        return Err(fail("HIBERNATING","절전 중인 세션을 먼저 깨우세요."))
    }
    if !t.meta["projectTask"].is_null()&&t.meta["projectTask"]!=false{
        let card=&t.meta["projectTask"];
        let Some(run)=card["runId"].as_str().filter(|v|v.len()==36)else{
            return Err(fail("PROJECT_CAPACITY","프로젝트 작업 세션의 실행 상태를 확인하세요."))
        };
        let first=t.meta["queuedChat"][0]["id"]==format!("project-{run}");
        if first&&op!="drain"&&!(op=="send"&&b["keys"].is_array()){
            return Err(fail("PROJECT_STARTING","작업 지시를 전달 중입니다. 잠시 후 다시 시도하세요."))
        }
    }
    if !matches!(t.meta["agent"].as_str(),Some("codex"|"claude"|"agy"|"cursor")){
        return Err(fail("UNSUPPORTED_TERMINAL","CLI 대화 세션을 선택하세요."))
    }
    Ok(())
}
pub(super) fn duplicate(t:&Term,s:&crate::state::State)->bool{
    t.meta["agent"]=="codex"&&t.meta["sessionId"].as_str().is_some_and(|v|!v.is_empty())&&
        s.terms.values().any(|p|p.id!=t.id&&p.exited.is_none()&&p.hibernate.is_none()&&
            p.meta["agent"]=="codex"&&p.meta["sessionId"]==t.meta["sessionId"]&&
            !crate::launch::find::shadow(p,s))
}

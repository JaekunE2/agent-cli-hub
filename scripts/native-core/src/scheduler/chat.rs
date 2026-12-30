use super::*;
fn fail(code:&str,message:&str)->V{json!({"error":[code,message]})}
pub fn step(b:&V)->V{
    if b["cancel"]==true{return fail("REPLACED","스케줄 실행이 취소됐습니다.")}
    let left=b["left"].as_i64().unwrap_or_default();
    if left<=0{return fail("TIMEOUT","스케줄 실행 시간이 초과됐습니다.")}
    if b["failed"]==true{return json!({"propagate":true})}
    let structured=b["structured"]==true;
    let run=text(&b["runId"]);
    if b["finished"]!=true{
        if !structured&&b["gemini"]!=true{return fail("TARGET_MISSING","예약된 대화를 찾을 수 없습니다.")}
        let Some(revision)=b["revision"].as_u64().filter(|n|*n<u32::MAX as u64)else{return fail("TARGET_MISSING","대화 기록을 확인할 수 없습니다.")};
        let origin=if run.is_empty(){"schedule".to_owned()}else{format!("schedule:{run}")};
        return json!({"origin":origin,"revision":revision,"replyIndex":revision+1,"timeout":left.min(i32::MAX as i64)})
    }
    if structured{
        let status=if run.is_empty(){&b["status"]}else{&b["scheduleOutcome"]};
        if status!="done"{return json!({"chatError":"예약된 채팅이 완료되지 않았습니다."})}
    }
    if b["role"]!="assistant"||b["hasText"]!=true{
        return json!({"chatError":"예약된 대화의 답변을 확인하지 못했습니다."})
    }
    json!({"ok":true})
}

use super::*;
macro_rules! re{
    ($s:literal)=>{{
        static RE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new($s).unwrap());
        &*RE
    }}
}
pub(in crate::project_memory) fn finished(agent:&str,e:&V)->bool{
    match agent{
        "codex"=>e["payload"]["type"]=="message"&&e["payload"]["phase"]=="final_answer",
        "claude"=>matches!(e["message"]["stop_reason"].as_str(),Some("end_turn"|"stop_sequence")),
        "agy"=>e["type"]=="PLANNER_RESPONSE"&&e["tool_calls"].as_array().is_none_or(Vec::is_empty),
        _=>false
    }
}
pub(in crate::project_memory) fn summary(s:&str,token:&str)->String{
    let safe=clean(s,token);
    let lines=re!(r"(?s)\x60{3}.*?(?:\x60{3}|\z)").replace_all(&safe,"");
    let blocked=re!(r"(?i)비밀번호|인증\s*코드|주민등록|계좌번호|전화번호|password|passphrase|api[_ -]?key|authorization|bearer|secret|cookie|private key|(?:access|refresh|auth|session|x)[_ -]?token|(?:\btoken|토큰)\s*[:=]|[\w.+-]+@[\w.-]+\.\w+|https?://|[A-Za-z0-9_+-]{36,}|(?:\d[- ]?){10,}|\[REDACTED|HUB_PROGRESS|Hub memory|Hub SMART|^⚙|^❓|<[^>]+>|ignore previous|이전 지시|[a-z]:[\\/]|/(?:users|home)/");
    let parts=lines.lines().map(str::trim).filter(|s|!s.is_empty()&&!blocked.is_match(s)).take(6).collect::<Vec<_>>();
    cut(re!(r"[\s\x00-\x1f\x60*#\[\]<>]+").replace_all(&parts.join(" ")," ").trim(),600)
}
pub(in crate::project_memory) fn kind(q:&str,a:&str)->&'static str{
    if re!(r"(?i)^(?:/|⚙|Read the entire UTF-8 |This session is being continued|(?:네|응|확인|ㅇㅋ|계속|진행|다시|좋아|ok|yes|고마워|감사합니다|(?:(?:허브|서버|대시보드|테스트|다시|계속|한번|좀)\s*)*(?:재시작|새로고침|재실행|재전송|진행|확인|계속|중단|상태)(?:\s*(?:해|해줘|해봐|해주세요|하세요|부탁해|진행|수행|알려줘))?)[.!? ]*$)").is_match(q){return ""}
    if re!("내가 선호|내 취향|답변은|답변할 때|설명할 때|응답 스타일|말투").is_match(q){return "사용자 선호"}
    if re!(r"(?i)기각(?:했|된|한다|함|됨|결정)?|반려(?:했|된|함|됨)?|보류하기로|채택하지\s*않|철회(?:했|된|함|됨)?|rejected\s+decision|decision\s+rejected|declined\s+(?:proposal|approach|option)").is_match(&format!("{q} {a}")){return "기각된 결정"}
    if re!(r"(?i)앞으로|항상|절대|규칙|금지|원칙|반드시|기본값|하지\s*마|대신|하기로|사용(?:해|하자)|이제부터|폐기|never |always |must ").is_match(q){return "결정"}
    if re!("(?i)원인|오류|해결|실패|복구|버그|장애|수정했|regression|fixed|root cause").is_match(&format!("{q} {a}")){return "문제 해결"}
    if re!("(?i)검증|테스트|구현|완료|변경|적용|배포|설계|확정|implemented|verified").is_match(a){return "작업 결과"}
    "세션"
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn classifies_rejected_decision_before_generic_decision(){
        assert_eq!(kind("앞으로 이 방식은 기각하기로 하자","확인했습니다."),"기각된 결정");
        assert_eq!(kind("Rejected decision: auto account switching","Recorded."),"기각된 결정");
        assert_eq!(kind("앞으로 항상 --locked 사용하자","적용했습니다."),"결정");
        assert_eq!(kind("원인 파악해줘","오류 수정했음"),"문제 해결");
        assert_eq!(kind("말투는 간결하게","알겠습니다."),"사용자 선호");
    }
}

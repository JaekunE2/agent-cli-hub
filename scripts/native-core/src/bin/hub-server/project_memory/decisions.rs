use super::*;

pub(super) fn topic(s:&str)->String{
    static KEY:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"(?i)^(?:(?:앞으로|이제부터|항상|결정|기각|대체|철회|변경|번복)\s*[:：]?\s*)?(.{2,80}?)(?:은 |는 |을 |를 |[:：]|\s+(?:기각|반려|철회|취소|보류|사용|채택|승인|폐기|거부|대신|적용|선택))").unwrap());
    let v=s.trim_start_matches("사용자 요청 · ").trim();
    let value=KEY.captures(v).and_then(|c|c.get(1)).map_or(v,|m|m.as_str());
    value.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}
pub(super) fn state(kind:&str)->bool{
    matches!(kind,"사용자 선호"|"결정"|"기각된 결정"|"변경된 결정"|"철회된 결정")
}
pub(super) fn repeated(subject:&str,reason:&str,query:&str)->bool{
    let mut rejected=omh::RejectedDecisionStore::new();
    rejected.record(subject,reason);
    let candidate=query::terms(query).join(" ");
    rejected.check_reproposal(&candidate,0.5).is_some()
}
pub(super) fn classify(request:&str,response:&str)->&'static str{
    static CHANGED:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"(?i)기각\s*(취소|철회)|번복|재채택|다시\s*채택|(?:대체|전환|변경)(?:했|함|하자|하기로|해줘|한다|할게)|reversed decision|supersed(?:ed|es)").unwrap());
    if CHANGED.is_match(request){return "변경된 결정"}
    if request.contains("철회")||request.contains("withdrawn decision"){return "철회된 결정"}
    let kind=turns::kind(request,response);
    if response.is_empty()&&matches!(kind,""|"세션"){"기록"}else{kind}
}

use super::*;
use regex::RegexSet;
use std::sync::LazyLock;
static PATTERNS:LazyLock<RegexSet>=LazyLock::new(||RegexSet::new([
    r"(?i)(?-u:\b)429(?-u:\b)|too many requests|(?:usage|rate)[_ -]?limit|quota|resource_exhausted|한도|할당량",
    r"(?i)(?-u:\b)401(?-u:\b)|unauthorized|not authenticated|authentication (?:failed|required)|log[ -]?in|sign[ -]?in|invalid[_ -](?:grant|api[_ -]?key)|token.{0,48}expired|로그인|인증.{0,32}(?:실패|만료|필요)",
    r"(?i)(?-u:\b)403(?-u:\b)|forbidden|access denied|permission denied|EACCES|EPERM|권한.{0,32}(?:없|부족)",
    r"(?i)ECONN|ETIMEDOUT|ENOTFOUND|network error|fetch failed|timed out|timeout",
    r"(?i)EADDRINUSE|port(?-u:\b).*(?:already|in use|occupied)|포트.*(?:사용 중|충돌)",
    r"(?i)ENOENT|not recognized|command not found|ModuleNotFound|runtime.*(?:missing|required)|런타임.*(?:누락|필요)"
]).unwrap());
fn kind(b:&V)->&str{
    let reason=text(&b["reason"]);
    if matches!(reason,"TIMEOUT"|"CANCELLED"){return reason}
    for k in ["stderr","stdout"]{
        let s=text(&b[k]);
        let mut units=0;
        let start=s.char_indices().rev().take_while(|(_,c)|{units+=c.len_utf16();units<=32000})
            .last().map_or(0,|(i,_)|i);
        if let Some(i)=PATTERNS.matches(&s[start..]).iter().next(){
            return ["quota","auth","access","network","port","runtime"][i]
        }
    }
    "start"
}
pub fn classify(b:&V)->V{
    let label=kind(b);
    json!({"kind":label,"message":guidance(text(&b["failureKind"])).or_else(||guidance(label))})
}
fn guidance(kind:&str)->Option<&'static str>{
    match kind{
        "TIMEOUT"=>Some("실행 시간이 초과됐습니다. 작업량과 스케줄 제한 시간을 확인하세요."),
        "CANCELLED"=>Some("앱 실행이 취소됐습니다. 필요하면 다시 실행하세요."),
        "start"=>Some("앱 실행에 실패했습니다. 앱 설정과 입력 파일을 확인하세요."),
        _=>crate::schedule::view::hint::CAUSES.iter().find(|x|x.0==kind).map(|x|x.1)
    }
}

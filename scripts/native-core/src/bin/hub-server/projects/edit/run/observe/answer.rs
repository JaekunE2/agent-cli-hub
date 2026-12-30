use super::*;
use regex::Regex;
macro_rules! test{
    ($value:expr,$pattern:literal)=>{{
        static RE:std::sync::LazyLock<Regex>=std::sync::LazyLock::new(||Regex::new($pattern).unwrap());
        RE.is_match($value)
    }}
}
pub(crate) fn reason(t:&V,response:&str)->&'static str{
    static DROP:std::sync::LazyLock<Regex>=std::sync::LazyLock::new(||Regex::new(
        r"(?ims)\x60{3}.*?(?:\x60{3}|\z)|~{3}.*?(?:~{3}|\z)|^>[^\n]*|\x1b\[[0-9;]*m|(?:승인|동의|허가)[이가은는]?\s*필요(?:하지\s*않|가?\s*없)|\b(?:don't|do not|never|no longer)\s+(?:need|awaiting)\s+(?:your\s+)?(?:approval|permission|confirmation)\b").unwrap());
    let clean=DROP.replace_all(response,"");
    let body=clean.trim();
    let tail=&body[body.char_indices().rev().nth(719).map(|v|v.0).unwrap_or(0)..];
    let done=test!(tail,r"(?i)완료했|통과했|구현했|수정했|tests? passed");
    if test!(body,r"(?im)^\s*(?:❓|HUB_NEEDS_INPUT\s*[:：])"){return "질문에 답변해 주세요."}
    if test!(tail,r"(?i)(?:승인|허가|동의)(?:을|이|해)?\s*(?:주시면|주셔야|주실|하시면|하셔야|후에?[\s,]+.{0,25}(?:하겠|할 예정)|필요|대기|부탁|해\s*주세요)|\b(?:waiting for|awaiting|need|pending|once you give)\s+(?:your\s+)?(?:approval|permission|confirmation)|\b(?:please approve|if you approve|once you approve)\b"){
        return "실행 승인을 기다리고 있습니다."
    }
    if test!(tail,r"(?i)(?:진행|적용|구현|시작|수정|실행)(?:해도 될까요|할까요|해도 되나요)|(?:선택|결정|알려)\s*해?\s*주세요[.?]?$|(?:shall I|should I|may I|can I|do you want me to) (?:proceed|start|implement|continue|apply|make)")||
        !done&&test!(tail,r"(?i)(?:무엇|어떤|어느|어떻게|어디|which|what|where|how).{0,100}[?？]$"){return "질문에 답변해 주세요."}
    if t["kind"]=="dev"&&!done&&(test!(body,r"(?i)^(?:#{1,5}\s*)?(?:(?:(?:구현|작업|수정)\s*)?계획(?:입니다)?|(?:implementation )?plan)\s*[.:：]?\s*(?:\n|$)")||
        test!(tail,r"(?i)아직 .{0,25}(?:않았|전입니다)|계획만 (?:제시|작성)|구현(?:할 예정|하겠습니다)[.!]?$|\b(?:no changes (?:made|yet)|implementation pending|plan only)\b")){
        return "구현 결과가 없는 계획입니다. 작업 대화에서 진행 여부를 확인하세요."
    }
    ""
}

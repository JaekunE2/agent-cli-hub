use super::*;
use regex::{Regex, RegexSet};
use std::sync::LazyLock;

static TITLES: LazyLock<RegexSet> = LazyLock::new(|| RegexSet::new([
    r"(?i)리뷰|교차\s*검토|코드\s*감사|아키텍처\s*감사|review|audit",
    r"(?i)테스트|검증|점검|QA|벤치마크|E2E|회귀|test|verif|validat|assert|benchmark",
    r"(?i)배포|문서|가이드|매뉴얼|릴리스|패키징|CI/CD|도커|운영|deploy|release|doc|readme|docker|publish|ops",
    r"(?i)설계|기획|정의|범위|요구\s*사항|아키텍처|구조|분석|조사|초안|명세|plan|design|spec|architect|requir|scope|analy|research",
    r"(?i)개발|구현|작성|추가|연동|적용|생성|빌드|컴포넌트|API|UI|화면|기능|모듈|수정|개선|implement|build|create|add|develop|feature|integrate|code",
]).unwrap());
static DETAIL: LazyLock<Regex> = LazyLock::new(|| Regex::new(
    r"(?i)테스트\s*실행|검증\s*절차|통과\s*여부\s*확인|unit\s*test|integration\s*test"
).unwrap());

pub(super) fn infer<'a>(t: &'a V, title: &str, detail: &str) -> Result<&'a str> {
    let kinds = ["review", "test", "ops", "plan", "dev"];
    if let Some(value) = t.get("kind") {
        let kind = value.as_str().ok_or(Invalid)?;
        if kinds.contains(&kind) { return Ok(kind); }
        if !kind.is_empty() { return Err(Invalid); }
    }
    Ok(match TITLES.matches(title).iter().next() {
        Some(i) => kinds[i],
        None if DETAIL.is_match(detail) => "test",
        None => "dev",
    })
}

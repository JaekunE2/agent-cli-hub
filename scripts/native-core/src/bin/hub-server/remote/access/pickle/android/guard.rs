use super::*;
use std::sync::LazyLock;
use regex::Regex;
mod actions;
mod target;
pub(super) use actions::action;
const BLOCKED:Error=(Code::FORBIDDEN,"민감하거나 확인이 필요한 화면입니다. 기기에서 직접 확인하세요.");
static CREDENTIAL:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)비밀번호|비번|패스워드|암호|인증번호|인증코드|보안카드|보안코드|password|passwd|passcode|verification code|\b(otp|pin|pwd|cvv|cvc)\b|토큰|api[_ -]?key|secret|[•●∙*]{3,}|\b[0-9]{6}-[1-8][0-9]{6}\b|\b([0-9]{4}[- ]?){3}[0-9]{3,4}\b|\b(sk|ghp|gho|xox[abp]|eyJ)[-_A-Za-z0-9.]{16,}").unwrap());
static RISK:LazyLock<Regex>=LazyLock::new(||Regex::new(r"(?i)송금|이체|출금|인출|환전|결제|구매|주문|충전|구독|선물하기|탈퇴|삭제|제거|초기화|해지|보내|전송|발송|제출|게시|댓글|밀어서|slide to|transfer|withdraw|remit|\b(pay|buy|order|send|post)\b|purchase|checkout|subscribe|delete|remove|uninstall|erase|reset|publish|submit|로그인|로그아웃|sign (in|out)").unwrap());
static HISTORY:LazyLock<Regex>=LazyLock::new(||Regex::new(r"^(나의\s*|내\s*|최근\s*)?(주문|결제|구매|송금|이체|출금|충전|구독|전송|배송)(\s*[·/]\s*\S{2,4}|\s*배송)?\s*(내역|목록|이력|기록)(\s*(조회|보기|확인))?$").unwrap());
pub(super) fn secret_text(s:&str)->bool{CREDENTIAL.is_match(s)||s.to_ascii_lowercase().contains("token")}
fn danger(s:&str)->bool{secret_text(s)||RISK.is_match(s)&&!HISTORY.is_match(s.trim())}
fn label(v:&V)->String{
    ["text","desc","id","href"].iter().map(|k|text(&v[*k])).filter(|s|!s.is_empty()).collect::<Vec<_>>().join(" ")
}
pub(super) fn screen(o:&V)->Result<()>{
    let all=rows(&o["elements"]);
    if all.is_empty()||all.len()>3000{return Err(BLOCKED)}
    if all.iter().any(|e|e["type"]=="password"||e["password"]==true||secret_text(&label(e))||
        e["clickable"]==true&&danger(text(&e["text"]))&&!HISTORY.is_match(text(&e["text"])))||
        text(&o["text"]).lines().any(danger){return Err(BLOCKED)}
    Ok(())
}
#[cfg(test)]mod tests;

use regex::Regex;
use std::sync::LazyLock;
fn pattern(s:&str)->Regex{Regex::new(s).unwrap()}
static SELECTED:LazyLock<Regex>=LazyLock::new(||pattern(r"^[›❯>●]\s+\S"));
static BULLET:LazyLock<Regex>=LazyLock::new(||pattern(r"^(?:[›❯>▶]\s+)?[•◦○●◉]\s+\S"));
static QUESTION:LazyLock<Regex>=LazyLock::new(||pattern(r"^[?？]\s+\S"));
static OPTION:LazyLock<Regex>=LazyLock::new(||pattern(r"^(?:[›❯>●]\s+)?\d+[.)]\s+\S"));
static ONCE:LazyLock<Regex>=LazyLock::new(||pattern(r"(?i)^[›❯>]\s+(?:1[.)]\s+)?(?:yes,? proceed|allow once)\s*[│┃]?$"));
static FOOTER:LazyLock<Regex>=LazyLock::new(||pattern(r"(?i)^(?:press )?enter to confirm (?:or |[·•] )?esc to (?:cancel|deny|reject)\.?$"));
static ASK:LazyLock<Regex>=LazyLock::new(||pattern(r"(?i)^(?:would you like to run the following command|do you want to (?:allow|run|proceed)|approve this command|allow\b.*\?)"));
static MENU:LazyLock<Regex>=LazyLock::new(||pattern(r"(?i)enter(?: to)? (?:select|confirm)|esc to (?:deny|reject|skip)|arrow keys to select|navigate.*space\s+toggle.*enter\s+submit|(?:enter|엔터)(?:키)?(?:로|를 눌러|\s*[:·])\s*(?:확인|선택)"));
static YESNO:LazyLock<Regex>=LazyLock::new(||pattern(r"(?i)\?\s*(?:\[y/n\]|\(y/n\))$"));

pub(super) fn read(lines:&[String])->(&'static str,bool){
    let rows:Vec<_>=lines.iter().rev().take(20).map(|s|s.trim().trim_start_matches(['│','┃']).trim_start()).collect();
    let Some(last)=rows.first()else{return ("",false)};
    if rows.iter().take(3).any(|s|matches!(*s,"›"|"❯"|">")){return ("",false)}
    let mut chosen=rows.iter().filter(|s|SELECTED.is_match(s));
    let selection=chosen.next();
    let numbered=OPTION.is_match(last)&&rows.iter().filter(|s|OPTION.is_match(s)).count()>=2&&
        rows.iter().any(|s|s.ends_with(['?','？']));
    let bullet_prompt=rows.iter().take(4).any(|s|BULLET.is_match(s))&&
        rows.iter().position(|s|QUESTION.is_match(s))
            .is_some_and(|qi|rows[..qi].iter().filter(|s|BULLET.is_match(s)).count()>=2);
    if !YESNO.is_match(last)&&!(selection.is_some()&&(MENU.is_match(last)||numbered)){
        return if bullet_prompt{("selection",false)}else{("",false)}
    }
    let question=rows.iter().any(|s|ASK.is_match(s));
    let quick=question&&selection.is_some_and(|s|ONCE.is_match(s))&&chosen.next().is_none()&&FOOTER.is_match(last);
    let approval=question||rows.iter().any(|s|ONCE.is_match(s)||s.contains("승인하시겠습니까")||s.contains("허용하시겠습니까"));
    (if approval{"approval"}else{"selection"},quick)
}

#[cfg(test)]
mod tests{
    use super::read;
    #[test]
    fn detects_question_bullet_selection(){
        let lines:Vec<String>=[
            "? 사내 PC에 공유할 화면이...",
            "• 전체 화면 공유",
            "• 특정 창만 공유",
            "• 공유하지 않음",
        ].into_iter().map(String::from).collect();
        assert_eq!(read(&lines),("selection",false));
    }
}

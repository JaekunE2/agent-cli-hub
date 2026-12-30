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

fn is_border(s:&str)->bool{
    !s.is_empty()&&s.chars().all(|c|matches!(c,
        '─'|'━'|'═'|'┄'|'┅'|'┈'|'┉'|'╭'|'╮'|'╰'|'╯'|'┌'|'┐'|'└'|'┘'|
        '├'|'┤'|'┬'|'┴'|'┼'|'│'|'┃'|'║'|'╎'|'▀'|'▄'|'█'|'·'|'•'|' '
    ))
}
fn is_footer_chrome(s:&str)->bool{
    if s.is_empty()||is_border(s)||matches!(s,"›"|"❯"|">"){return true}
    if s.chars().count()>140||s.ends_with(['?','？'])||OPTION.is_match(s)||BULLET.is_match(s)||MENU.is_match(s){
        return false
    }
    let lower=s.to_ascii_lowercase();
    if lower.contains("for shortcuts")||lower.contains("tab to queue")||
        lower.contains("esc to interrupt")||lower.contains("ctrl+c to"){
        return true
    }
    if (lower.contains("context left")||lower.contains("% left")||lower.contains("context window"))&&
        (lower.contains('·')||lower.contains('|')||lower.contains('│')||lower.contains('%')){
        return true
    }
    if lower.starts_with("model:")||lower.starts_with("dir:")||lower.starts_with("cwd:"){
        return true
    }
    if !SELECTED.is_match(s)&&!lower.contains("enter ")&&!lower.contains("esc ")&&
        (lower.contains("·")||lower.contains(" | "))&&
        (lower.contains("gpt-")||lower.contains("claude-")||lower.contains("gemini-")||
         lower.contains("% used")||lower.contains("% remaining")||
         s.contains(":\\")||s.starts_with('~')||s.starts_with('/')){
        return true
    }
    false
}

pub(super) fn read(lines:&[String])->(&'static str,bool){
    let all:Vec<_>=lines.iter().rev().take(20)
        .map(|s|s.trim().trim_matches(['│','┃']).trim()).collect();
    let mut skip=0usize;
    let mut saw_composer=false;
    while skip<all.len()&&skip<6{
        let clean=all[skip].trim_matches([' ','│','┃','║','╎']);
        if is_footer_chrome(clean){
            if matches!(clean,"›"|"❯"|">"){saw_composer=true}
            skip+=1;
        }else{
            break
        }
    }
    let rows=&all[skip..];
    let Some(last)=rows.first()else{return ("",false)};
    let mut chosen=rows.iter().filter(|s|SELECTED.is_match(s));
    let selection=chosen.next();
    let numbered=OPTION.is_match(last)&&rows.iter().filter(|s|OPTION.is_match(s)).count()>=2&&
        rows.iter().any(|s|s.ends_with(['?','？']))&&
        (!saw_composer||rows.iter().any(|s|SELECTED.is_match(s)&&OPTION.is_match(s)));
    let bullet_prompt=rows.iter().take(4).any(|s|BULLET.is_match(s))&&
        rows.iter().position(|s|QUESTION.is_match(s))
            .is_some_and(|qi|rows[..qi].iter().filter(|s|BULLET.is_match(s)).count()>=2);
    if !YESNO.is_match(last)&&!(selection.is_some()&&(MENU.is_match(last)||numbered)){
        return if bullet_prompt{("selection",false)}else{("",false)}
    }
    let question=rows.iter().any(|s|ASK.is_match(s));
    let quick=!saw_composer&&question&&selection.is_some_and(|s|ONCE.is_match(s))&&chosen.next().is_none()&&FOOTER.is_match(last);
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

    #[test]
    fn detects_codex_modal_above_composer_and_footer(){
        let rows=|ls:&[&str]|ls.iter().map(|s|s.to_string()).collect::<Vec<_>>();
        assert_eq!(read(&rows(&[
            "Replace goal?",
            "› 1. Replace goal",
            "  2. Keep current goal",
            "enter select · esc back",
            "›",
            "? for shortcuts · gpt-5.4 high · 75% left",
        ])),("selection",false));

        assert_eq!(read(&rows(&[
            "Clear goal?",
            "› 1. Yes, clear goal",
            "  2. Cancel",
            "────────────────────────",
            "›",
            "gpt-5.4 high · D:\\work · 80% context left",
        ])),("selection",false));

        // Plain idle composer and normal numbered reply must not trigger
        assert_eq!(read(&rows(&[
            "All tests pass.",
            "›",
            "? for shortcuts · gpt-5.4 high · 75% left",
        ])),("",false));

        assert_eq!(read(&rows(&[
            "› what are the steps?",
            "1. First step",
            "2. Second step",
            "›",
            "? for shortcuts",
        ])),("",false));

        // Approval above composer still detects but never auto-quick-approves
        assert_eq!(read(&rows(&[
            "Would you like to run the following command?",
            "› 1. Yes, proceed",
            "  2. No",
            "Press enter to confirm or esc to cancel",
            "›",
        ])),("approval",false));
    }
}

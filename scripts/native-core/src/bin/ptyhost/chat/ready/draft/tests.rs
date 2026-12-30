use super::*;
fn check(text:&str)->bool{
    let mut p=vt100::Parser::default();
    p.process(text.as_bytes());
    present(p.screen())
}
#[test]
fn protect_user_text_only_in_live_input(){
    for line in ["› 제출 전 한글","❯ draft","» [Pasted text 368 chars]","  > 보존",
        "› Ask anything","› 입력\x1b[1;3H"]{assert!(check(line),"{line}")}
    assert!(check(&format!("› {}","한".repeat(64))));
    for line in ["› ",">","word > code","› 이전 요청\r\n작업 완료\r\n","› Ask anything\x1b[1;3H",
        "❯ \x1b[2mdim suggestion\x1b[0m\x1b[1;3H","› 이전 메시지\r\n\r\n› "]{
        assert!(!check(line),"{line}")
    }
}


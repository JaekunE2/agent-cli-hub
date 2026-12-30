use regex::Regex;
use std::sync::LazyLock;

// Automatic xterm reports must reach the PTY without consuming a pending approval.
pub(super) fn automatic(data:&str)->bool{
    if !data.starts_with('\x1b')||data.contains(['\r','\n']){return false}
    static REPORT:LazyLock<Regex>=LazyLock::new(||Regex::new(concat!(
        r"\A(?:\x1b(?:\[(?:[IO]|0n|\??[0-9]+;[0-9]+R|[?>][0-9;]+c|\??[0-9]+;[0-9]+\$y|[468];[0-9]+;[0-9]+t|<3[2-9];[0-9]+;[0-9]+M)",
        r"|\](?:1[012]|4;[0-9]+);rgb:(?:[0-9a-fA-F]{1,4}/){2}[0-9a-fA-F]{1,4}(?:\x07|\x1b\\)",
        r"|P(?:0\$r|1\$r[0-9]+(?:;[0-9]+)*(?:[mqr]|[ \x22][qp]))\x1b\\))+\z"
    )).unwrap());
    REPORT.is_match(data)
}
#[test]
fn terminal_reports_do_not_capture_keys(){
    for value in ["\x1b[I\x1b[O","\x1b[?1;2R","\x1b]10;rgb:abc/ffff/0000\x1b\\","\x1b[<32;18;3M"]{
        assert!(automatic(value))
    }
    for value in ["\x1b","\x03","\x1b[A","\x1b[200~paste\x1b[201~","\x1b[1;1R\r"]{
        assert!(!automatic(value))
    }
}

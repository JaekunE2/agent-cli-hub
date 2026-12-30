use regex::Regex;
use std::sync::LazyLock;
pub(super) fn clean(raw:&str,token:&str)->String{
    static ANSI:LazyLock<Regex>=LazyLock::new(||Regex::new(r"\x1b\[[0-9;?]*[A-Za-z]").unwrap());
    static SECRET:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r#"(?im)^.*(?:token|secret|passwd|password|authorization|private[-_ ]?key|api[-_ ]?key)["']?\s*[:=].*$|glpat-[\w-]+|https?://[^/\s]+@"#).unwrap());
    let v=ANSI.replace_all(raw,"");
    let v=crate::redaction::clean(&v,token);
    SECRET.replace_all(&v,"[민감 정보 가림]").into_owned()
}

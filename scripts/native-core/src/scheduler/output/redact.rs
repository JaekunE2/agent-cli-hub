use super::*;
use regex::Regex;
use std::sync::LazyLock;
static SECRET:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r#"(?i)(?-u:\b)(?:Bearer\s+[^\s"',;]+|(?:smds_|sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza)[a-z0-9_-]+|eyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+|(?:api[_ -]?key|token|password|secret)(?-u:\b)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+))"#
).unwrap());
static PATH:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r#"(?i)["'](?:[a-z]:[\\/]|\\\\|/)[^"'\r\n]+["']|(?:(?-u:\b)[a-z]:[\\/]|\\\\)[^\s"'<>]+|(^|[^a-z0-9_:/])/[^/\s"'<>][^\s"'<>]*"#
).unwrap());
static SPACE:LazyLock<Regex>=LazyLock::new(||Regex::new(r"[\p{Cc}\s\x{feff}]+").unwrap());
#[napi]
pub fn schedule_summary(mut raw:String,sensitive:Vec<String>)->String{
    let mut seen=HashSet::new();
    for literal in sensitive.iter().filter(|s|!s.is_empty()){
        if seen.insert(literal){raw=raw.replace(literal,"[redacted]")}
    }
    let safe=SECRET.replace_all(&raw,"[redacted]");
    let safe=PATH.replace_all(&safe,"${1}[path]");
    let safe=SPACE.replace_all(&safe," ");
    let s=safe.trim();
    let mut end=s.len().min(4096);
    while !s.is_char_boundary(end){end-=1}
    s[..end].into()
}

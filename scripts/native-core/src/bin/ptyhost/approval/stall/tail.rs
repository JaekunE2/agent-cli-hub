use regex::Regex;
use std::sync::LazyLock;

static HINT:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)log in|sign in|authenticat|expired|limit|too many requests|quota|429|context|% used|compact|fail|assertionerror|exit code"
).unwrap());

pub(in crate::approval) fn dirty(output:&str)->bool{HINT.is_match(output)}

static AUTH:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)please log in|sign in to continue|authentication required|re-authenticate|oauth token expired"
).unwrap());
static RATE:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)rate limit|too many requests|\bhttp 429\b|usage limit reached|quota exceeded|limit resets? (?:in|at)\s+\d"
).unwrap());
static CTX:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)context (?:window|limit|full) (?:exceeded|reached|full)|context full|\b9[0-9]%\s*(?:context used|used)|auto-?compact(?:ing)?\s+(?:required|recommended|soon)"
).unwrap());
static FAIL:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)\bfail\b|\b[1-9]\d*\s+fail(?:ing|ed)\b|assertionerror|exit code [1-9]"
).unwrap());

// Only retain a fixed reason code. Prompts and command output may contain private data.
pub(in crate::approval) fn reason(rows:&[String])->&'static str{
    let mut left=1400;
    for s in rows.iter().rev().take(12){
        let line=s.trim();
        if line.len()>left{break}
        left-=line.len();
        if line.starts_with(['›','❯','>'])||!dirty(line){continue}
        if AUTH.is_match(line){return "auth"}
        if RATE.is_match(line){return "rate"}
        if CTX.is_match(line){return "context"}
        if FAIL.is_match(line){return "fail"}
    }
    ""
}


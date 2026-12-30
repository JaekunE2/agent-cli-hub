use regex::Regex;
use std::{borrow::Cow,sync::LazyLock};

static RULES:LazyLock<Vec<(Regex,&str)>>=LazyLock::new(||[
    (r"(?s)-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----.*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|\z)","[REDACTED_PRIVATE_KEY]"),
    (r"\bsk-[a-zA-Z0-9_-]{16,}","[REDACTED_KEY]"),
    (r"\b(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}","[REDACTED_GH_TOKEN]"),
    (r"\bAIza[0-9A-Za-z_-]{20,}","[REDACTED_GOOGLE_KEY]"),
    (r"\bxox[baprs]-[A-Za-z0-9-]{10,}","[REDACTED_SLACK_TOKEN]"),
    (r"(?i)(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}","$1[REDACTED_BEARER]"),
    (r#"(?i)((?:x-token|api[_-]?key|secret|password|passwd|access[_-]?token|auth[_-]?token)["']?\s*[:=]\s*["']?)[^\s"'\x60,;}{]{8,}"#,"$1[REDACTED]"),
].into_iter().map(|(pattern,repl)|(Regex::new(pattern).unwrap(),repl)).collect());

pub fn clean(text:&str,token:&str)->String{
    let mut out=Cow::Borrowed(text);
    for (re,repl) in RULES.iter(){
        if let Cow::Owned(s)=re.replace_all(&out,*repl){out=Cow::Owned(s)}
    }
    if !token.is_empty()&&out.contains(token){out.replace(token,"[REDACTED_HUB_TOKEN]")}
    else{out.into_owned()}
}

use regex::Regex;
use std::sync::LazyLock;

static COLOR:LazyLock<Regex>=LazyLock::new(|| Regex::new(r"\x1b\[[0-9;]*m").unwrap());
static MARK:LazyLock<Regex>=LazyLock::new(|| Regex::new(
    r"(?i-u)(?:^|:[ \t]*|>|\[)(?:fatal |cmake )?(error(?:[: \t\[\]]|$)|undefined reference to |undefined symbol: |cannot find -l)"
).unwrap());

pub(super) fn parse(line:&str)->Option<(&'static str,String)> {
    let clean=COLOR.replace_all(line.trim(),"");
    let marker=MARK.captures(&clean)?.get(1)?;
    // Ignore source location prefixes; preserve diagnostic codes such as E0308 or TS2322.
    let message=clean[marker.start()..].trim();
    let lower=message.to_ascii_lowercase();
    if ["error: could not compile","error: aborting due to","error: linker command failed",
        "error] build failure","error] compilation error","error: build failed"]
        .iter().any(|s|lower.starts_with(*s)){return None}
    let has=|terms:&[&str]| terms.iter().any(|s|lower.contains(*s));
    let kind=if has(&["lnk","undefined reference","undefined symbol","cannot find -l","linking with","linker error"]){
        "link"
    }else if has(&["cannot find module","failed to select a version","no matching package",
        "could not resolve","failed to get ","unresolved import","ts2307","nu1101","e0432","e0433"]){
        "dependency"
    }else if clean.to_ascii_lowercase().starts_with("cmake error")
        || has(&["msb","parse manifest","tsconfig","configuration error","config file"]){
        "configuration"
    }else{"compiler"};
    Some((kind,message.to_owned()))
}

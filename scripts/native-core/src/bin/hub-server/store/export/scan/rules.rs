use super::*;
use regex::Regex;
use std::sync::LazyLock;

static PRIVATE:LazyLock<Regex>=LazyLock::new(||Regex::new(concat!(
    r"(?i)(^\.|^id_(?:rsa|dsa|ecdsa|ed25519)|(?:^|[-_. ])",
    r"(?:secrets?|credentials?|tokens?|passwords?|private|auth|oauth|api[_-]?keys?|keys?|settings|accounts?|env|ssh|cookies?|vault|sessions?)(?:[-_. ]|$)|",
    r"(?:^|[-_. ])(?:config|configuration|appsettings)(?:[-_. ].*)?\.(?:json|ya?ml|ini|conf|toml|xml|properties)|",
    r"\.(?:zip|7z|rar|tar|gz|key|pem|pfx|p12|jks|ppk|crt|cer|keystore|sqlite3?|db|bak|log)$|",
    r"^(?:app\.json|share_readme\.md|apps\.json|app-runs\.json|app-updates\.json|con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$))"
)).unwrap());

pub(super) fn allowed(name:&str)->bool{
    !name.contains('\\')&&!PRIVATE.is_match(name)&&registry::relative(name).is_some()
}
pub(super) fn directory(name:&str,include:bool)->bool{
    let lower=name.to_lowercase();
    !matches!(lower.as_str(),"venv"|"node_modules"|"__pycache__"|"store-apps"|"uploads"|"logs"|"cache")
        &&(include||!matches!(lower.as_str(),"산출물"|"reports"|"report"|"outputs"|"output"|"dist"))
}
pub(super) fn outputs(app:&V,include:bool)->Result<Vec<String>,Fail>{
    let mut excluded=vec![];
    if !include{
        for name in ["viewDir","dataDir"]{
            let raw=text(&app["outputs"][name]).trim();
            if raw.is_empty(){continue}
            let path=registry::relative(raw).ok_or_else(denied)?;
            let path=path.to_string_lossy().replace('\\',"/").to_lowercase();
            excluded.push(if path=="."{String::new()}else{path.trim_start_matches("./").into()});
        }
    }
    Ok(excluded)
}

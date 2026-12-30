use std::sync::LazyLock;
pub(in crate::projects::edit::run::review) fn safe(text:&str,token:&str)->bool{
    static FIELD:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r#"(?i)["'](?:api[_-]?key|secret|passwd|password|access[_-]?token|auth[_-]?token|x-token)["']\s*:\s*["'][^"'\n]{8,}"#
    ).unwrap());
    !text.contains('\0')&&!text.contains("PRIVATE KEY-----")&&!FIELD.is_match(text)&&
        crate::redaction::clean(text,token)==text
}
pub(in crate::projects::edit::run::review) fn allowed(path:&str,token:&str)->bool{
    !path.is_empty()&&!path.contains([':', '\\'])&&safe(path,token)&&crate::git_review::code_allowed(path)&&
        path.to_ascii_lowercase().split('/').all(|part|{
            !part.starts_with('.')&&!part.is_empty()&&!matches!(part.split('.').next(),
                Some("credentials"|"secrets"|"secret"|"id_rsa"|"id_ed25519"))&&
            !part.starts_with("auth.json")
        })
}
#[test]
fn never_export_private_names_or_structured_secret_fields(){
    for path in ["src/.env","auth.json.bak","secrets/a.js","app/CREDENTIALS/file","file.pfx","../outside"]{
        assert!(!allowed(path,"private-value"))
    }
    assert!(allowed("src/main.rs","private-value"));
    assert!(!safe("private-value","private-value"));
    assert!(!safe(r#"{"access_token":"sample-example"}"#,"private-value"));
    assert!(!safe("-----BEGIN RSA PRIVATE KEY-----","private-value"));
    assert!(safe("let pass = true;","private-value"));
}

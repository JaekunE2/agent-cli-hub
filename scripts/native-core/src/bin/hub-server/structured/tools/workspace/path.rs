use super::*;

pub fn resolve(roots: &[String],value: &str) -> Result<(PathBuf,String)> {
    let raw = value.replace('\\',"/");
    if raw.is_empty() || raw.len()>4096 || raw.chars().any(char::is_control) ||
        raw.starts_with("//") || raw.split('/').any(|v|v=="..") {return Err(INVALID)}
    let path = Path::new(&raw);
    let full = if path.is_absolute() {path.to_owned()} else {Path::new(&roots[0]).join(path)};
    let rel = roots.iter().find_map(|r|full.strip_prefix(r).ok()).ok_or(INVALID)?;
    let mut parts = vec![];
    for part in rel.components() {
        let std::path::Component::Normal(name) = part else {return Err(INVALID)};
        let name = name.to_str().ok_or(INVALID)?;
        if !allowed(name) {return Err(INVALID)}
        parts.push(name);
    }
    if parts.is_empty() || !files::directory(full.parent().ok_or(INVALID)?).map_err(|_| INVALID)? {
        return Err(INVALID)
    }
    let relative = parts.join("/");
    Ok((full,relative))
}

pub fn allowed(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    config::paths::valid(name) && !(lower.starts_with('.') ||
        matches!(lower.as_str(),"data"|"node_modules"|"config.json"|"auth.json"|"accounts.json"|"llm-tools"|"llm-rules.md"|"id_rsa"|"id_ed25519"|"uploads"|"target"|"dist"|"build") ||
        ["secret","credential","password","token"].iter().any(|s|lower.contains(*s)) ||
        [".pem",".pfx",".key",".p12",".env",".sqlite",".db"].iter().any(|s|lower.ends_with(*s)))
}

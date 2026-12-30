pub fn resolve(model: &str, effort: &str) -> (String, String) {
    let m = model.trim();
    let e = effort.trim();
    let normalized = if e == "max" { "xhigh" } else { e };
    let lower = m.to_ascii_lowercase();
    if m.is_empty() {
        return (String::new(), normalized.into());
    }
    if lower == "gemini-pro-orchestrator" || lower.starts_with("gemini-pro-orchestrator-") {
        return (m.into(), String::new());
    }
    if matches!(
        m,
        "gemini-3-pro" | "gemini-3.1-pro-high" | "gemini-3.1-pro-low"
    ) {
        let default = if m.ends_with("-high") {
            "high"
        } else if m.ends_with("-low") {
            "low"
        } else {
            ""
        };
        return (
            "gemini-3.1-pro".into(),
            if e.is_empty() { default } else { e }.into(),
        );
    }
    let (family, suffix) = lower
        .rsplit_once('-')
        .filter(|(f, s)| !f.is_empty() && matches!(*s, "low" | "medium" | "high" | "xhigh" | "max"))
        .unwrap_or((&lower, ""));
    let levels: &[&str] = match family {
        "gemini-4-neon" | "gemini-4-hydrogen" => &["low", "medium", "high", "xhigh"],
        "gemini-4-carbon" | "gemini-4-argon" | "gemini-3.8-flash" | "claude-opus-5-5"
        | "claude-sonnet-5-5" => &["low", "medium", "high"],
        "gpt-oss-120b" => &["medium"],
        _ => &[],
    };
    let target = if normalized.is_empty() {
        suffix
    } else {
        normalized
    };
    if let Some(default) = levels.last() {
        let chosen = if levels.contains(&target) {
            target
        } else if levels.contains(&suffix) {
            suffix
        } else {
            default
        };
        return (format!("{family}-{chosen}"), chosen.into());
    }
    if !suffix.is_empty() {
        return (format!("{}-{target}", &m[..family.len()]), target.into());
    }
    (m.into(), e.into())
}

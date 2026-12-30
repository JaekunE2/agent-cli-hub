use super::*;

pub(super) fn trim(s: &str) -> &str {
    s.trim_matches(|c: char| c == '\u{feff}' || (c != '\u{85}' && c.is_whitespace()))
}

pub(super) fn text(v: &V, max: usize, required: bool) -> Result<&str> {
    v.as_str().filter(|s| s.encode_utf16().count() <= max && (!required || !trim(s).is_empty()))
        .ok_or(Invalid)
}

pub(super) fn optional(v: &V, max: usize) -> Result<&str> {
    if v.is_null() { Ok("") } else { text(v, max, false) }
}

pub(super) fn agent<'a>(v: &'a V, default: &'a str) -> Result<&'a str> {
    match v.get("agent").map(V::as_str) {
        None | Some(Some("")) => Ok(default),
        Some(Some(a @ ("claude" | "codex" | "agy" | "cursor"))) => Ok(a),
        _ => Err(Invalid),
    }
}

pub(super) fn truthy(v: &V) -> bool {
    !v.is_null() && v != false && v.as_f64() != Some(0.0) && v != ""
}

fn created(v: &V) -> V {
    match v {
        V::Number(_) => v.clone(),
        V::Bool(true) => json!(1),
        V::Array(a) if a.len() == 1 && !a[0].is_boolean() => created(&a[0]),
        V::String(s) => {
            let s = trim(s);
            if let Ok(n) = s.parse::<i64>() { return json!(n); }
            json!(s.parse::<f64>().ok().filter(|n| n.is_finite()).unwrap_or(0.0))
        }
        _ => json!(0),
    }
}

pub(super) fn versions(v: &V) -> Result<Vec<V>> {
    if v.is_null() { return Ok(vec![]); }
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in v.as_array().ok_or(Invalid)? {
        let number = text(&item["number"], 29, true)?;
        let goal = text(&item["goal"], 6000, true)?;
        if number.split('.').count() != 3 || !seen.insert(number)
            || number.split('.').any(|s| s.is_empty() || s.len() > 9
                || (s.starts_with('0') && s.len() > 1) || !s.bytes().all(|b| b.is_ascii_digit())) {
            return Err(Invalid);
        }
        out.push(json!({"number":number, "goal":trim(goal), "createdAt":created(&item["createdAt"]),
                        "baseCommit":"", "completedCommit":""}));
    }
    Ok(out)
}

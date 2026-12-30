use super::*;

pub fn update(id: &str, b: &V) -> Result<V> {
    if id.is_empty() || !registry::servers()?.iter().any(|s| s["id"] == id) { return Err(UNKNOWN) }
    let file = File::open(PERF)?;
    let mut all = object(&file)?;
    let mut next = all.get(id).cloned().unwrap_or(json!({}));
    if !next.is_object() { return Err(IO) }
    if (1..=200).contains(&text(&b["model"]).encode_utf16().count()) {
        next["model"] = b["model"].clone();
    }
    if matches!(text(&b["effort"]),"auto"|"off"|"on"|"low"|"medium"|"high"|"xhigh"|"max") {
        next["effort"] = b["effort"].clone();
    }
    if let Some(n @ 1..=4194304) = b["maxContextTokens"].as_u64() {
        next["maxContextTokens"] = json!(n);
    }
    if next.as_object().ok_or(IO)?.is_empty() {
        all.as_object_mut().ok_or(IO)?.remove(id);
    } else {
        all[id] = next;
    }
    file.save(&all)?;
    Ok(json!({"perf":all,"settings":all[id]}))
}

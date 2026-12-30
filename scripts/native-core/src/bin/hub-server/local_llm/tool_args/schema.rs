use super::*;

fn matches(v: &V, kind: &V) -> bool {
    match kind {
        V::Null => true,
        V::Array(types) => types.iter().any(|t|matches(v,t)),
        _ => match text(kind) {
            "integer" => v.as_f64().is_some_and(|n|n.abs() <= 9007199254740991.0 && n.fract() == 0.0),
            "number" => v.is_number(),
            "boolean" => v.is_boolean(),
            "string" => v.is_string(),
            "array" => v.is_array(),
            "object" => v.is_object(),
            "null" => v.is_null(),
            _ => false,
        }
    }
}

pub fn accept(v: &V, rule: &V) -> bool {
    if !matches(v,&rule["type"]) { return false }
    if let Some(n) = v.as_f64() {
        if rule["minimum"].as_f64().is_some_and(|min|n < min) ||
            rule["maximum"].as_f64().is_some_and(|max|n > max) { return false }
    }
    if let Some(items) = v.as_array() {
        let count = items.len() as u64;
        if rule["minItems"].as_u64().is_some_and(|min|count < min) ||
            rule["maxItems"].as_u64().is_some_and(|max|count > max) { return false }
        if !items.iter().all(|item|matches(item,&rule["items"]["type"])) { return false }
    }
    true
}

pub fn required(out: &Fields, schema: &V) -> Checked<()> {
    let has = |rule: &V| rows(&rule["required"]).iter().all(|k|out.contains_key(text(k)));
    if !has(schema) { return Err(INVALID) }
    if let Some(choices) = schema["oneOf"].as_array() {
        let valid = choices.iter().filter(|c|has(c) &&
            (!c["not"]["required"].is_array() || !has(&c["not"]))).count();
        if valid != 1 { return Err(INVALID) }
    }
    Ok(())
}

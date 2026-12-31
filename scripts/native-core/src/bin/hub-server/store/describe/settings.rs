use super::*;

fn private(field: &V) -> bool {
    static SENSITIVE: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)secret|key|token|pass|auth|credential|cookie|private|session|account|bearer|login|user|email|(?:^|_)pin(?:_|$)|비밀번호|인증|계정|비밀|키|토큰").unwrap());
    matches!(text(&field["type"]), "secret" | "cli-account") ||
        ["key","label","description"].iter().any(|k| SENSITIVE.is_match(text(&field[*k])))
}

fn public(app: &V) -> Vec<V> {
    rows(&app["settings"]).iter().filter(|s|s.is_object()).cloned().map(|mut field| {
        let default = text(&field["default"]);
        if private(&field) {
            field["default"] = json!("");
            if let Some(map) = field.as_object_mut() { map.remove("options"); }
        } else if field["type"] == "url" && default.contains(['@','?','#']) {
            field["default"] = json!("");
        } else {
            field["default"] = json!(crate::redaction::clean(default,""));
        }
        field
    }).collect()
}

// Never echo the environment or free-form values, even when a new manifest retypes a secret.
fn current(fields: &[V], previous: &V, source: &V) -> V {
    if !previous.is_object() { return V::Null; }
    let old = &previous["storeSource"];
    if old["key"] != source["key"] ||
        (!text(&old["manifestId"]).is_empty() && old["manifestId"] != source["manifestId"]) {
        return V::Null;
    }
    let mut result = json!({});
    for field in fields.iter().filter(|s| !private(s)) {
        let key = text(&field["key"]);
        let Some(prior) = rows(&previous["settings"]).iter().find(|s| s["key"] == key) else { continue };
        if private(prior) || prior["type"] != field["type"] { continue; }
        let value = previous["env"][key].as_str().unwrap_or(text(&prior["default"]));
        let safe = match text(&field["type"]) {
            "bool" => matches!(value, "0"|"1"|"true"|"false"),
            "number" => key.ends_with("PORT") && value.parse::<u16>().is_ok(),
            "text" => (key=="PORT"||key.ends_with("_PORT")) && value.bytes().all(|n|n.is_ascii_digit())
                && value.len()<=5 && value.parse::<u16>().is_ok_and(|n|n>0),
            "select" => [prior,field].iter().all(|s| rows(&s["options"]).iter().any(|o| o["value"] == value)),
            _ => false,
        };
        if safe && crate::redaction::clean(value,"") == value { result[key] = json!(value); }
    }
    result
}

pub(in crate::store) fn display(app:&V,previous:&V,source:&V)->(Vec<V>,V){
    let mut fields=public(app);
    let values=current(&fields,previous,source);
    if values.is_object(){
        for f in &mut fields{
            let key=text(&f["key"]);
            if values.get(key).is_none()&&!text(&previous["env"][key]).is_empty(){
                f["configured"]=json!(true);
                f["default"]=json!("");
            }
        }
    }
    (fields,values)
}

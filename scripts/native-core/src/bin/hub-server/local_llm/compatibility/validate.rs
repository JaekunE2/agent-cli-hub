use super::*;

pub fn check(target: &str, name: &str, args: &str, content: &str) -> &'static str {
    if target == "verify" {
        return if name.is_empty() && content.trim() == "blue" { "ok" } else { "mismatch" }
    }
    if name.is_empty() { return "unsupported" }
    if name != target { return "wrongTool" }
    let expected = probes::expected(name);
    let Some(values) = normalize(name,args) else { return "invalidArgs" };
    if values == expected { "ok" } else { "mismatch" }
}

fn normalize(name: &str, args: &str) -> Option<V> {
    let raw = serde_json::from_str(args).ok()?;
    let schema = probes::parameters(name)?;
    let mut out = tool_args::prepare(name,raw,&schema).ok()?;
    if name == "apply_patch" { out["patch"] = json!(text(&out["patch"]).trim().replace("\r\n","\n")) }
    if name == "write_file" {
        let s = text(&out["content"]);
        out["content"] = json!(s.strip_suffix("\r\n").or_else(||s.strip_suffix('\n')).unwrap_or(s));
    }
    Some(out)
}

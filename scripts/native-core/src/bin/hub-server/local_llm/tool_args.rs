use super::{json, rows, text, V};
use serde_json::Map;
mod normalize;
mod schema;
#[path="compatibility/validate/patch.rs"] mod patch;
#[cfg(test)] mod tests;
type Fields = Map<String,V>;
type Checked<T> = Result<T,&'static str>;
const INVALID: &str = "TOOL_ARGUMENTS";

fn alias<'a>(name: &str, key: &'a str, fields: &V) -> &'a str {
    match (name,key) {
        ("list_dir"|"open_folder"|"print_tree","directory") => "path",
        ("search","pattern") => "query",
        ("search","file_pattern") => "glob",
        ("search","path"|"file_path") => "directory",
        ("find","name") => "query",
        ("read_file"|"open_file","line_start") => "start_line",
        ("read_files","files") => "paths",
        ("write_file","text") => "content",
        ("edit_file","old_string") => "old_text",
        ("edit_file","new_string") => "new_text",
        ("run_command"|"exec","executable") => "command",
        ("run_command"|"exec","arguments") => "args",
        ("run_command"|"exec","cmd") => "script",
        ("apply_patch","input"|"diff") => "patch",
        (_,"file_path") if fields.get("path").is_some() => "path",
        _ => key,
    }
}

// Normalize untrusted model output before schema checks, without executing the call.
pub(crate) fn prepare(name: &str, mut raw: V, schema: &V) -> Checked<V> {
    if name == "apply_patch" && raw.is_string() {
        raw = json!({"patch":patch::recover(text(&raw)).ok_or(INVALID)?});
    }
    let V::Object(mut fields) = raw else { return Err(INVALID) };
    if name.starts_with("mcp_") { return Ok(V::Object(fields)) }
    let props = &schema["properties"];
    normalize::fields(name,&mut fields,props)?;
    let mut out = Fields::new();
    for (key,v) in fields {
        let field = alias(name,&key,props);
        let rule = props.get(field).ok_or(INVALID)?;
        if out.get(field).is_some_and(|old| old != &v) || !schema::accept(&v,rule) {
            return Err(INVALID)
        }
        out.insert(field.to_owned(),v);
    }
    schema::required(&out,schema)?;
    Ok(V::Object(out))
}

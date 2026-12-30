use super::*;
mod ranges;

fn digits(v: &mut V) {
    if let Some(s) = v.as_str().filter(|s| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())) {
        if let Ok(n) = s.parse::<u64>() { *v = json!(n) }
    }
}

pub fn fields(name: &str, f: &mut Fields, props: &V) -> Checked<()> {
    match name {
        "run_command"|"exec" => f.retain(|k,v| !v.is_null() ||
            !matches!(k.as_str(),"command"|"executable"|"script"|"cmd"|"args"|"arguments"|"cwd")),
        "search"|"print_tree" => f.retain(|k,v| !matches!(k.as_str(),"cwd"|"directory"|"path"|"file_path") ||
            !(v.is_null() || v.as_str().is_some_and(|s| s.trim().is_empty()))),
        "read_file"|"open_file" => {
            for k in ["line","start_line","line_start","line_end","end_line","head","tail","max_lines"] {
                if let Some(v) = f.get_mut(k) {
                    if v.is_null() { f.remove(k); } else { digits(v) }
                }
            }
            ranges::normalize(f)?;
        }
        "read_files" => if let Some(v) = f.get_mut("max_lines") {
            if v.is_null() { f.remove("max_lines"); }
            else {
                digits(v);
                if let (Some(n),Some(max)) = (v.as_u64(),props["max_lines"]["maximum"].as_u64()) {
                    if n <= 9007199254740991 && n > max { *v = json!(max) }
                }
            }
        },
        _ => (),
    }
    Ok(())
}

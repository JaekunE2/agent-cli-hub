use super::*;

fn merge(f: &mut Fields, from: &str, to: &str) -> Checked<()> {
    if let Some(v) = f.remove(from) {
        if f.get(to).is_some_and(|old| old != &v) { return Err(INVALID) }
        f.insert(to.to_owned(),v);
    }
    Ok(())
}

pub fn normalize(f: &mut Fields) -> Checked<()> {
    merge(f,"line_start","start_line")?;
    merge(f,"line_end","end_line")?;
    if f.contains_key("line") {
        merge(f,"line","start_line")?;
        if !["max_lines","end_line","head","tail"].iter().any(|k|f.contains_key(*k)) {
            f.insert("max_lines".into(),json!(1));
        }
    }
    if let Some(v) = f.remove("end_line") {
        let first = match f.get("start_line") {
            Some(value) => value.as_u64().ok_or(INVALID)?,
            None => 1,
        };
        let last = v.as_u64().ok_or(INVALID)?;
        if first == 0 || first > last || last > 9007199254740991 || last-first >= 1000 {
            return Err(INVALID)
        }
        let count = json!(last-first+1);
        if f.get("max_lines").is_some_and(|n|n != &count) { return Err(INVALID) }
        f.insert("max_lines".into(),count);
    }
    if let Some(head) = f.get("head") {
        if !f.contains_key("tail") && matches!(head.as_u64(),Some(1..=1000)) &&
            f.get("start_line").is_none_or(|v|v == 1) && f.get("max_lines").is_none_or(|n|n == head) {
            f.remove("start_line");
            f.remove("max_lines");
        }
    }
    Ok(())
}

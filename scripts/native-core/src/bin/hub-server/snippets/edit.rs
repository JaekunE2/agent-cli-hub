use super::*;

fn text(v: &V) -> &str { v.as_str().unwrap_or_default().trim() }

fn limited(s: &str, mut units: usize) -> String {
    s.chars().take_while(|ch| {
        let n = ch.len_utf16();
        if units < n { return false }
        units -= n;
        true
    }).collect()
}

pub(super) fn apply(list: &mut Vec<V>, b: &V) -> Result<(), Fail> {
    let name = text(&b["name"]).trim_start_matches('/');
    if !(1..=40).contains(&name.chars().count()) ||
        !regex::Regex::new(r"^[\p{L}\p{N}_.-]+$").map_err(|_| IO)?.is_match(name) {
        return Err((Code::BAD_REQUEST, "스니펫 명령어 이름은 공백 없이 1~40자로 입력하세요."))
    }
    let key = name.to_lowercase();
    let same = |s: &V| text(&s["name"]).to_lowercase() == key;
    if b["action"] == "delete" {
        list.retain(|s| !same(s));
        return Ok(())
    }
    let prompt = limited(text(&b["prompt"]), 8000);
    if prompt.is_empty() {
        return Err((Code::BAD_REQUEST, "스니펫 프롬프트 내용을 입력하세요."))
    }
    let row = json!({"name":name,"title":limited(text(&b["title"]),80),
        "prompt":prompt,"updatedAt":crate::usage::millis()});
    if let Some(old) = list.iter_mut().find(|s| same(s)) {
        for (k, v) in row.as_object().ok_or(IO)? { old[k.as_str()] = v.clone(); }
    } else {
        list.push(row);
    }
    Ok(())
}

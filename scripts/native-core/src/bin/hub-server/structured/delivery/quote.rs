use super::*;
const BAD: Fail = (Code::BAD_REQUEST,"참조할 메시지 또는 선택 범위를 다시 확인하세요.");
pub fn checked(doc: &V,q: &V) -> Result<V> {
    let messages = rows(&doc["messages"]);
    let index = if text(&q["id"]).is_empty() {
        q["index"].as_u64().ok_or(BAD)? as usize
    } else {
        messages.iter().position(|m|m["id"] == q["id"]).ok_or(BAD)?
    };
    let source = messages.get(index).ok_or(BAD)?;
    let value = text(&q["text"]);
    if value.trim().is_empty() || value.chars().count() > 2400 {return Err(BAD)}
    let mut out = json!({"index":index,"text":value});
    if let Some(id) = source.get("id") {out["id"] = id.clone()}
    Ok(out)
}

pub fn format(m: &V) -> String {
    let s = text(&m["text"]);
    let q = &m["quote"];
    if q.is_null() {return s.to_owned()}
    let excerpt = text(&q["text"]).replace("\r\n","\n").replace('\n',"\n> ");
    format!("> [참조 #{}]\n> {excerpt}\n\n{s}",num(&q["index"]).saturating_add(1))
}

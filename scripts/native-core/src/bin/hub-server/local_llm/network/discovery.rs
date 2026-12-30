use super::*;
use std::collections::HashSet;

async fn discover(url: &str, openai: bool) -> Result<(Vec<String>, V)> {
    let (suffix, list, name) = if openai { ("/models","data","id") } else { ("/api/tags","models","name") };
    let data = fetch(format!("{url}{suffix}"),None,"서버의 모델 목록을 불러오지 못했습니다.").await?;
    let mut seen = HashSet::new();
    let mut names = Vec::new();
    let mut lengths = json!({});
    for entry in rows(&data[list]) {
        let id = text(&entry[name]);
        if !(1..=200).contains(&id.encode_utf16().count()) { continue }
        if seen.insert(id) { names.push(id.to_owned()) }
        if openai && (1..=9007199254740991).contains(&entry["max_model_len"].as_u64().unwrap_or(0)) {
            lengths[id] = entry["max_model_len"].clone();
        }
    }
    if names.is_empty() { return Err(bad("서버에서 사용할 수 있는 모델이 없습니다.")) }
    Ok((names,lengths))
}

pub async fn models(server: &V) -> Result<V> {
    let url = base(text(&server["url"]),false)?;
    let (names,_) = discover(&url,server["protocol"] == "openai").await?;
    Ok(json!({"models":names}))
}

pub async fn register(b: &V) -> Result<V> {
    let label = text(&b["label"]);
    let raw = text(&b["url"]);
    if label.trim().is_empty() || label.encode_utf16().count() > 80 || raw.encode_utf16().count() > 512 {
        return Err(bad("서버 이름과 API 주소를 확인하세요."))
    }
    let url = base(raw,false)?;
    let openai = url.to_ascii_lowercase().ends_with("/v1");
    let (mut names, mut lengths) = discover(&url,openai).await?;
    names.truncate(200);
    let id = crate::schedule_write::new_uuid().map_err(|_| IO)?;
    let mut server = json!({"id":id,"label":label.trim(),"url":url,"models":names});
    if openai {
        lengths.as_object_mut().ok_or(IO)?.retain(|k,_| names.contains(k));
        server["protocol"] = json!("openai");
        server["contextLengths"] = lengths;
    }
    Ok(server)
}

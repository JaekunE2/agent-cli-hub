use super::*;

pub fn qwen4(lower: &str) -> bool {
    let id = lower.strip_prefix("qwen/").unwrap_or(lower);
    id.strip_prefix("qwen4").is_some_and(|s| s.is_empty() || s.starts_with([':', '/', '-']))
}

pub fn reasoning(server: &V, model: &str, effort: &str) -> Option<String> {
    let value = match effort {
        "off" => "none",
        "on" => "medium",
        "low"|"medium"|"high"|"xhigh"|"max" => effort,
        _ if server["protocol"] != "openai" && qwen4(&model.to_ascii_lowercase()) => "low",
        _ => return None,
    };
    Some(value.to_owned())
}

pub async fn efforts(server: &V, model: &str) -> Result<V> {
    if !rows(&server["models"]).iter().any(|s| s == model) { return Err(INVALID) }
    let mut values = vec!["auto"];
    let lower = model.to_ascii_lowercase();
    if server["protocol"] == "openai" {
        if qwen4(&lower) { values.extend(["off","low","high","xhigh"]) }
        else if lower.contains("gemma-4") { values.extend(["off","low","medium","high"]) }
        else if lower.contains("gpt-oss") { values.extend(["low","medium","high"]) }
    } else {
        let url = base(text(&server["url"]),false)?;
        let info = fetch(format!("{url}/api/show"),Some(json!({"model":model})),
            "모델의 추론 설정을 불러오지 못했습니다.").await?;
        if let Some(levels) = info["thinking"]["values"].as_array() {
            for level in levels {
                let name = match level {
                    V::Bool(false) => "off",
                    V::Bool(true) => "on",
                    _ => match text(level) {
                        "off" => "off", "on" => "on", "low" => "low", "medium" => "medium",
                        "high" => "high", "xhigh" => "xhigh", "max" => "max", _ => continue,
                    },
                };
                if !values.contains(&name) { values.push(name) }
            }
        } else if rows(&info["capabilities"]).iter().any(|v| v == "thinking") {
            values.extend(["off","on"]);
        }
    }
    Ok(json!({"efforts":values}))
}

pub async fn vision(server: &V,model: &str) -> Result<bool> {
    let url = base(text(&server["url"]),true)?;
    if server["protocol"] == "openai" {return Ok(qwen4(&model.to_ascii_lowercase()))}
    let info = fetch(format!("{url}/api/show"),Some(json!({"model":model})),
        "모델의 이미지 지원 여부를 확인하지 못했습니다.").await?;
    Ok(rows(&info["capabilities"]).iter().any(|v|v=="vision"))
}

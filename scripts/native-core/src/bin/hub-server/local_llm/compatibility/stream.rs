use super::*;
type Status = &'static str;

fn failure(e: reqwest::Error) -> Status {
    if e.is_timeout() { "timeout" } else { "connection" }
}
pub async fn probe(req: reqwest::RequestBuilder, name: &str, step: &mut V) -> Status {
    let mut response = match req.send().await { Ok(r) => r, Err(e) => return failure(e) };
    if !response.status().is_success() {
        step["http"] = json!(response.status().as_u16());
        return "http"
    }
    let mut buf = Vec::new();
    loop {
        match response.chunk().await {
            Ok(Some(chunk)) => {
                if buf.len() + chunk.len() > 65536 { return "format" }
                buf.extend_from_slice(&chunk);
                if buf.ends_with(b"\n") && buf.trim_ascii_end().ends_with(b"[DONE]") { break }
            }
            Ok(None) => break,
            Err(e) => return failure(e),
        }
    }
    let Ok(data) = std::str::from_utf8(&buf) else { return "format" };
    inspect(data,name).unwrap_or("format")
}

fn inspect(data: &str, target: &str) -> Option<Status> {
    let (mut name,mut args,mut content) = (String::new(),String::new(),String::new());
    let (mut seen, mut done) = (false,false);
    for line in data.lines().filter_map(|l| l.strip_prefix("data:").map(str::trim)) {
        if line == "[DONE]" { done = true; break }
        let event: V = serde_json::from_str(line).ok()?;
        event.as_object()?;
        if !event["error"].is_null() { return Some("server") }
        let Some(choice) = event["choices"].get(0) else { continue };
        seen = true;
        if choice["finish_reason"] == "length" { return Some("length") }
        done |= !text(&choice["finish_reason"]).is_empty();
        let delta = &choice["delta"];
        if !delta["content"].is_null() { content += delta["content"].as_str()? }
        if delta["tool_calls"].is_null() { continue }
        for tool in delta["tool_calls"].as_array()? {
            let f = &tool["function"];
            f.as_object()?;
            if !tool["index"].is_null() && tool["index"] != 0 ||
                !tool["type"].is_null() && tool["type"] != "function" { return None }
            name += text(&f["name"]);
            match &f["arguments"] {
                V::Null => (),
                V::String(s) => args += s,
                other => args += &other.to_string(),
            }
        }
    }
    (seen && done).then(|| validate::check(target,&name,&args,&content))
}

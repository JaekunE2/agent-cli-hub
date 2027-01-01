use super::*;
use std::time::{Duration, Instant};
mod probes;
mod stream;
mod validate;

static CHECKING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
const INTERNAL: Fail = bad("이 PC 또는 내부망에 등록된 로컬 모델을 선택하세요.");

pub async fn inspect(b: &V) -> Result<V> {
    let id = text(&b["id"]);
    let model = text(&b["model"]);
    let server = registry::get(id).await.map_err(|e| if e == UNKNOWN { INVALID } else { e })?;
    if !rows(&server["models"]).iter().any(|s| s == model) ||
        model.trim().is_empty() || model.encode_utf16().count() > 200 { return Err(INVALID) }
    let url = network::base(text(&server["url"]),true).map_err(|_| INTERNAL)?;
    if regex::Regex::new(r"(?i)[:-]cloud($|:)").map_err(|_| IO)?.is_match(model) { return Err(INTERNAL) }
    let _lock = CHECKING.try_lock().map_err(|_| bad("호환성 검사가 이미 진행 중입니다."))?;
    let perf = tokio::task::spawn_blocking(settings::performance).await.map_err(|_| IO)??;
    let saved = &perf[id];
    let effort = if saved["model"] == model { text(&saved["effort"]) } else { "auto" };
    let prefix = if server["protocol"] == "openai" { "" } else { "/v1" };
    let endpoint = format!("{url}{prefix}/chat/completions");
    let mut body = json!({"model":model,"stream":true,"max_tokens":256,"tools":probes::tools()});
    if server["protocol"]!="openai"{
        if let Some(ctx @ 1..=4_194_304)=saved["maxContextTokens"].as_u64(){
            body["options"]=json!({"num_ctx":ctx});
        }
    }
    if let Some(reasoning) = network::reasoning(&server,model,effort) {
        body["reasoning_effort"] = json!(reasoning);
    }
    let c = network::client(15)?;
    let deadline = Instant::now() + Duration::from_secs(60);
    let mut steps = Vec::new();
    let mut stopped = false;
    for (name,task) in probes::CASES {
        let mut step = json!({"name":name,"status":"skipped"});
        if !stopped {
            body["messages"] = probes::messages(task);
            let call = stream::probe(c.post(&endpoint).json(&body),name,&mut step);
            let status = tokio::time::timeout(deadline.saturating_duration_since(Instant::now()),call)
                .await.unwrap_or("timeout");
            stopped = matches!(status,"http"|"connection"|"timeout"|"server");
            step["status"] = json!(status);
        }
        steps.push(step);
    }
    Ok(json!({"steps":steps}))
}

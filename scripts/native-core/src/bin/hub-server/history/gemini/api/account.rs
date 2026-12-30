use super::*;

pub fn list() -> Result<Vec<V>> {
    Ok(crate::store::accounts::candidates().map_err(|_|IO)?.into_iter()
        .filter(|s|s["agent"]=="agy" && s["id"]!="default")
        .map(|s|json!({"id":s["id"],"label":s["label"]})).collect())
}

pub fn key(id: &str) -> Result<String> {
    let err = bad("등록된 Gemini API 키를 확인하세요.");
    if id.is_empty() || id=="default" {return Err(err)}
    let mut env = json!({});
    crate::store::accounts::configure("agy",id,&mut env).map_err(|_|err)?;
    match env["GEMINI_API_KEY"].take() {
        V::String(s) if !s.is_empty() => Ok(s),
        _ => Err(err)
    }
}

pub fn valid_model(s: &str) -> bool {
    s.strip_prefix("gemini-").is_some_and(|id|(1..=100).contains(&id.len()) &&
        id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c,b'-'|b'.')))
}

type Cache = HashMap<String,(Instant,Vec<V>)>;
static MODELS: LazyLock<Mutex<Cache>> = LazyLock::new(Mutex::default);
pub async fn models(account: String) -> Result<Vec<V>> {
    let secret = spawn_blocking(move||key(&account)).await.map_err(|_|IO)??;
    let digest = crate::schedule::storage::digest(secret.as_bytes());
    if let Some((_,cached)) = MODELS.lock().map_err(|_|IO)?.get(&digest)
        .filter(|(at,_)| at.elapsed()<Duration::from_secs(300)) {
        return Ok(cached.clone())
    }
    let list = transport::models(&secret).await.unwrap_or_default();
    if list.is_empty() {return Ok(vec![json!({"id":MODEL,"label":MODEL})])}
    let mut cache = MODELS.lock().map_err(|_|IO)?;
    cache.retain(|_,(time,_)|time.elapsed()<Duration::from_secs(300));
    if cache.len()>=64 {cache.clear()}
    cache.insert(digest,(Instant::now(),list.clone()));
    Ok(list)
}

use super::*;
use std::{fs, path::Path};

const SERVERS: &str = "data/local-llm-servers.json";
mod saved;
use std::sync::atomic::{AtomicBool,Ordering};

static AVAILABLE:AtomicBool=AtomicBool::new(false);
pub(crate) fn available()->bool{AVAILABLE.load(Ordering::Relaxed)}

pub fn servers() -> Result<Vec<V>> {
    let config = File::open("config.json")?.read()?.unwrap_or(json!({}));
    if !config.is_object() { return Err(IO) }
    let cfg = &config["llm"];
    let mut list = Vec::new();
    let url = text(&cfg["url"]).trim_end_matches('/');
    if !url.is_empty() {
        let mut names = vec![];
        for key in ["agentModel","model","fastModel"] {
            let name = text(&cfg[key]);
            if !name.is_empty() && !names.contains(&name) { names.push(name) }
        }
        list.push(json!({"id":"default","label":"기존 서버","url":url,"models":names}));
    }
    let data = File::open(SERVERS)?.read()?.unwrap_or(json!([]));
    list.extend(data.as_array().ok_or(IO)?.iter().cloned());
    Ok(list)
}

pub async fn get(id: &str) -> Result<V> {
    let list = tokio::task::spawn_blocking(servers).await.map_err(|_| IO)??;
    list.into_iter().find(|s| !id.is_empty() && s["id"] == id).ok_or(UNKNOWN)
}

pub fn public() -> Result<Vec<V>> {
    let mut list = servers()?;
    for server in &mut list {
        let mut url = reqwest::Url::parse(text(&server["url"])).map_err(|_| IO)?;
        if !matches!(url.scheme(),"http"|"https") { return Err(IO) }
        url.set_username("").map_err(|_| IO)?;
        url.set_password(None).map_err(|_| IO)?;
        url.set_query(None);
        url.set_fragment(None);
        server["url"] = json!(url.as_str().trim_end_matches('/'));
        server.as_object_mut().ok_or(IO)?.retain(|key,_|
            matches!(key.as_str(),"id"|"url"|"label"|"models"|"protocol"|"contextLengths"));
    }
    AVAILABLE.store(list.iter().any(|server|rows(&server["models"]).iter().any(|m|
        !text(m).trim().is_empty())),Ordering::Relaxed);
    Ok(list)
}

pub fn add(row: V) -> Result<()> {
    let file = File::open(SERVERS)?;
    if servers()?.iter().any(|s| s["url"] == row["url"]) {
        return Err(bad("이미 등록된 서버입니다."))
    }
    let mut data = file.read()?.unwrap_or(json!([]));
    data.as_array_mut().ok_or(IO)?.push(row);
    file.save(&data)
}

pub use saved::remove;

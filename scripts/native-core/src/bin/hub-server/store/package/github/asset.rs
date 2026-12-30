use super::*;
use reqwest::{RequestBuilder,Url,Response};
mod route;
#[cfg(test)] mod tests;

pub(super) async fn body(mut r: Response, max: usize) -> Result<Vec<u8>,Fail> {
    if !r.status().is_success() || r.content_length().is_some_and(|n| n > max as u64) {
        return Err(failed());
    }
    let mut data = Vec::new();
    while let Some(part) = r.chunk().await.map_err(|_| failed())? {
        if part.len() > max - data.len() { return Err(failed()); }
        data.extend_from_slice(&part);
    }
    Ok(data)
}

fn request(url: Url, credential: &mut Option<String>) -> Result<RequestBuilder,Fail> {
    let mut req = crate::relay::http_client().ok_or_else(unavailable)?.get(url)
        .header("user-agent","Agent-CLI-Hub").timeout(Duration::from_secs(35));
    if let Some(t) = credential.take() {
        req = req.bearer_auth(t).header("accept","application/octet-stream");
    }
    Ok(req)
}

pub(super) async fn download(a: &V, repo: &str, mut token: Option<String>) -> Result<Vec<u8>,Fail> {
    let len = a["size"].as_u64().filter(|n| (1..=LIMIT).contains(n)).ok_or_else(failed)?;
    let mut url = route::start(a, repo, token.is_some())?;
    for _ in 0..4 {
        let res = request(url.clone(), &mut token)?.send().await.map_err(|_| failed())?;
        if !matches!(res.status().as_u16(), 301|302|303|307|308) {
            return body(res, len as usize).await;
        }
        let to = res.headers().get("location").and_then(|v| v.to_str().ok()).ok_or_else(failed)?;
        url = route::next(&url, to)?;
    }
    Err(failed())
}

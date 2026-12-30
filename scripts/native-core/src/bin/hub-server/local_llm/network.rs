use super::*;
use reqwest::{Client, Url};
use std::{net::IpAddr, time::Duration};
mod discovery;
mod options;
pub use discovery::{models, register};
pub use options::{efforts,qwen4,reasoning,vision};

pub fn client(seconds: u64) -> Result<Client> {
    Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(seconds)).build().map_err(|_| IO)
}

pub fn base(raw: &str, local_only: bool) -> Result<String> {
    let url = Url::parse(raw).map_err(|_| bad("서버 이름과 API 주소를 확인하세요."))?;
    if !matches!(url.scheme(),"http"|"https") || !url.username().is_empty() ||
        url.password().is_some() || url.query().is_some() || url.fragment().is_some() {
        return Err(bad("인증 정보가 없는 HTTP 또는 HTTPS 주소를 입력하세요."))
    }
    let host = url.host_str().ok_or(INVALID)?.trim_matches(['[',']']);
    let internal = match host.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private() ||
            ip.octets()[0] == 100 && (64..128).contains(&ip.octets()[1]),
        Ok(IpAddr::V6(ip)) => ip.is_loopback(),
        _ => host == "localhost",
    };
    if !internal && (local_only || url.scheme() == "http") {
        return Err(bad("외부 서버는 HTTPS 주소를 사용하세요."))
    }
    Ok(url.as_str().trim_end_matches('/').to_owned())
}

async fn fetch(url: String, body: Option<V>, message: &'static str) -> Result<V> {
    let fail = bad(message);
    let c = client(7)?;
    let req = match body {
        Some(input) => c.post(url).json(&input),
        None => c.get(url),
    };
    let mut response = req.send().await.map_err(|_| fail)?;
    if !response.status().is_success() { return Err(fail) }
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| fail)? {
        if data.len() + chunk.len() > 4 * 1024 * 1024 { return Err(fail) }
        data.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&data).map_err(|_| fail)
}

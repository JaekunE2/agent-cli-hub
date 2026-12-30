use reqwest::{Client, StatusCode};
use serde_json::Value;
use tauri::Url;

pub enum Readiness {
    Ready(String),
    Waiting(String),
    DifferentService,
}

pub async fn probe(client: &Client, endpoint: &Url, token: Option<String>, port: u16) -> Readiness {
    use Readiness::{DifferentService, Ready, Waiting};
    let response = match client.get(endpoint.clone()).send().await {
        Ok(response) => response,
        Err(_) => return Waiting("허브의 첫 응답을 기다리고 있습니다.".into()),
    };
    let status = response.status();
    if status.is_server_error() || status == StatusCode::TOO_MANY_REQUESTS {
        return Waiting(format!("허브가 준비 중입니다 (HTTP {}).", status.as_u16()));
    }
    if status != StatusCode::UNAUTHORIZED {
        return DifferentService;
    }
    // Never submit the local token until the anonymous Hub challenge is complete.
    match response.json::<Value>().await {
        Ok(body) if body["error"].as_str() == Some("bad token") => {}
        Ok(_) => return DifferentService,
        Err(_) => return Waiting("허브의 인증 응답을 다시 확인하고 있습니다.".into()),
    }

    let Some(token) = token else {
        return Waiting("Could not read the hub token from .token or url.txt.".into());
    };
    let Ok(response) = client
        .get(endpoint.clone())
        .header("x-token", &token)
        .send()
        .await
    else {
        return Waiting("The hub overview did not respond in time.".into());
    };
    match response.status() {
        StatusCode::OK => {
            let Ok(body) = response.json::<Value>().await else {
                return Waiting("Invalid overview response from the hub.".into());
            };
            if body["services"]["hub"]["port"].as_u64() != Some(u64::from(port)) {
                return DifferentService;
            }
            if body["services"]["ptyHost"]["ok"].as_bool() == Some(true) {
                crate::service::recovery::observed(&body);
                Ready(token)
            } else {
                Waiting("The PTY host did not become ready. Check hub/ptyhost.log.".into())
            }
        }
        StatusCode::UNAUTHORIZED => Waiting(
            "The running hub rejected the local token. Check CCD_HUB_DIR and the hub token files."
                .into(),
        ),
        status => Waiting(format!(
            "The hub overview returned HTTP {}.",
            status.as_u16()
        )),
    }
}

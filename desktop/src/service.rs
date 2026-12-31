use crate::{backend, hub};
use reqwest::Client;
use serde_json::Value;
use std::{path::Path, process::Child};
use tauri::Url;

mod verify;
mod conflict;
pub(crate) mod recovery;

async fn request(builder: reqwest::RequestBuilder, token: &str) -> Result<Value, String> {
    let response = builder
        .header("x-token", token)
        .send()
        .await
        .map_err(|_| "The local Hub did not respond.")?;
    if response.status() == reqwest::StatusCode::CONFLICT {
        let info = response.json::<Value>().await.unwrap_or_default();
        return Err(conflict::message(&info));
    }
    if !response.status().is_success() {
        return Err(format!("Hub returned HTTP {}.", response.status().as_u16()));
    }
    response
        .json()
        .await
        .map_err(|_| "Invalid Hub response.".into())
}

async fn identity(client: &Client, base: &Url, token: &str) -> Result<Value, String> {
    request(
        client.get(base.join("api/desktop/identity").unwrap()),
        token,
    )
    .await
}

pub async fn change(server: &mut Option<Child>, restart: bool) -> Result<Option<Url>, String> {
    change_checked(server, restart, None).await
}

pub(crate) async fn change_checked(server: &mut Option<Child>, restart: bool, expected: Option<u32>) -> Result<Option<Url>, String> {
    if crate::linked::active().is_some() {
        return Err("기존 허브에 연결된 상태입니다. 서버 관리는 기존 허브에서 진행하세요.".into());
    }
    let dir = backend::directory()?;
    let base = hub::base_url()?;
    let port = base.port_or_known_default().unwrap();
    if restart && expected.is_none() && verify::is_closed(port).await? {
        return hub::connect(server, None).await.map(Some);
    }
    let token = backend::token(&dir, &base).ok_or("Could not read the local Hub token.")?;
    let client = hub::client()?;
    let info = identity(&client, &base, &token).await?;
    let server_pid = pid(&info["pid"])?;
    if expected.is_some_and(|id| id != server_pid) { return Err("Hub PID changed".into()); }
    let pty_pid = pid(&info["ptyPid"])?;
    let pty_port = info["ptyPort"]
        .as_u64()
        .and_then(|p| u16::try_from(p).ok())
        .filter(|p| *p > 0)
        .ok_or("Invalid PTY port.")?;
    let runtime = backend::runtime_dir(&dir)?;
    let host = runtime.join("ptyhost.exe");
    check(&host, pty_port, pty_pid, false, false).await?;
    let executable = runtime.join("hub-server.exe");
    let owned = server.as_mut().is_some_and(|child| {
        child.id() == server_pid && matches!(child.try_wait(), Ok(None))
    });
    check(&executable, port, server_pid, restart, owned).await?;
    let result = request(
        client
            .post(base.join("api/desktop/shutdown").unwrap())
            .header("x-ccd-desktop-pid", server_pid)
            .json(&serde_json::json!({ "ptyPid": pty_pid, "stopPty": !restart })),
        &token,
    )
    .await?;
    if result["ok"].as_bool() != Some(true) {
        return Err(result["error"]
            .as_str()
            .unwrap_or("Hub refused to shut down.")
            .to_owned());
    }
    verify::wait_closed(port).await?;
    if server
        .as_ref()
        .is_some_and(|child| child.id() == server_pid)
    {
        *server = None;
    }
    if !restart {
        verify::wait_closed(pty_port).await?;
        return Ok(None);
    }
    let page = hub::connect(server, Some((pty_port,pty_pid))).await?;
    let new = identity(&client, &base, &token).await?;
    if pid(&new["pid"])? == server_pid || pid(&new["ptyPid"])? != pty_pid {
        return Err("The restarted Hub did not reconnect to the original PTY host.".into());
    }
    Ok(Some(page))
}

fn pid(value: &Value) -> Result<u32, String> {
    value
        .as_u64()
        .and_then(|p| u32::try_from(p).ok())
        .filter(|p| *p > 0)
        .ok_or_else(|| "The Hub process or PTY host is unavailable.".into())
}

async fn check(script: &Path, port: u16, expected: u32, allow_relative: bool, owned: bool) -> Result<(), String> {
    let script = script.to_owned();
    tauri::async_runtime::spawn_blocking(move || verify::process(&script, port, expected, allow_relative, owned))
        .await
        .map_err(|e| format!("Could not run Windows process inspection ({e})."))?
}

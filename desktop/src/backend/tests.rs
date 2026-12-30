use super::*;

#[test]
fn native_runtime_launcher_uses_only_its_own_binary() {
    let root=env::temp_dir().join("한글 설치 경로");
    let command=native_command(&root.join("hub")).unwrap();
    assert_eq!(command.get_program(),root.join("runtime/hub-server.exe"));
    assert_eq!(command.get_args().count(),0);
    assert!(command.get_envs().any(|(k,v)|k=="CCD_NATIVE_RELAY" && v.is_some_and(|s|s=="1")));
}

#[test]
fn token_prefers_file_and_only_accepts_the_selected_loopback_url() {
    let dir = env::temp_dir().join(format!("agent-cli-hub-token-test-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let secret = dir.join(".token");
    let url_file = dir.join("url.txt");
    let base = Url::parse("http://127.0.0.1:7777/").unwrap();
    let fallback_url = "http://127.0.0.1:7777/?t=fixture%26value";
    fs::write(&url_file, fallback_url).unwrap();
    fs::write(&secret, "file-fixture\r\n").unwrap();
    assert_eq!(token(&dir, &base).as_deref(), Some("file-fixture"));
    fs::remove_file(&secret).unwrap();
    assert_eq!(token(&dir, &base).as_deref(), Some("fixture&value"));
    for invalid in [
        "http://127.0.0.1:8888/?t=other-port",
        "http://example.invalid:7777/?t=other-origin",
        "http://127.0.0.1:7777/another-path?t=other-path",
    ] {
        fs::write(&url_file, invalid).unwrap();
        assert!(token(&dir, &base).is_none());
    }
    fs::remove_file(&url_file).unwrap();
    fs::remove_dir(&dir).unwrap();
}

// Reproduce a tray restart without touching the user's server or terminal host.
#[cfg(all(test, windows, not(hub_packaged)))]
#[test]
fn tray_restart_waits_for_slow_http_and_preserves_pty() {
    use crate::{backend, hub, service::change};
    use serde_json::Value;
    use std::{env, fs, net::TcpListener, process::Command};
    if env::var_os("HUB_RESTART_TEST_CHILD").is_none() {
        let status = Command::new(env::current_exe().unwrap())
            .arg("tray_restart_waits_for_slow_http_and_preserves_pty")
            .env("HUB_RESTART_TEST_CHILD", "1")
            .env_remove("CCD_PTY_PORT")
            .status()
            .unwrap();
        assert!(status.success());
        return;
    }
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = listener.local_addr().unwrap().port();
    let root = env::temp_dir().join(format!("hub restart {}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(root.join("public")).unwrap();
    fs::write(root.join("public/index.html"), "<!doctype html><html><body>ok</body></html>").unwrap();
    fs::write(root.join("public/app.js"), "console.log(\"ok\");").unwrap();
    fs::write(root.join(".token"), "fixture").unwrap();
    env::set_var("CCD_PORT", port.to_string());
    env::set_var("CCD_HUB_DIR", &root);
    env::set_var("CCD_PTY_PORT", "0");
    env::set_var("CCD_USAGE_URL", "disabled");
    env::set_var("CCD_USAGE_RESTART", "0");
    env::set_var("CCD_TELEGRAM", "0");
    env::set_var("CCD_GPU_GRANT", "0");
    env::set_var("CCD_RECOVER", "0");
    env::set_var("CCD_AUTOPILOT", "0");
    env::set_var("CCD_SCHEDULES", "0");
    env::set_var("CCD_NATIVE_RELAY", "0");
    env::remove_var("CCD_PTY_PID");
    env::remove_var("CCD_RECOVERY_FROM");
    drop(listener);
    let mut child = None;
    let result = tauri::async_runtime::block_on(async {
        let client = hub::client()?;
        let identity_url = format!("http://127.0.0.1:{port}/api/desktop/identity");
        let read_identity = || async {
            client
                .get(&identity_url)
                .header("x-token", "fixture")
                .send()
                .await
                .map_err(|e| e.to_string())?
                .json::<Value>()
                .await
                .map_err(|e| e.to_string())
        };
        child.replace(backend::start(&root, port, None)?);
        hub::connect(&mut child, None).await?;
        let first = read_identity().await?;
        let old_server_pid = first["pid"].as_u64().ok_or("Missing initial server pid")?;
        let old_pty_pid = first["ptyPid"].as_u64().ok_or("Missing initial pty pid")?;
        let restart = change(&mut child, true).await;
        let check = if restart.is_ok() {
            let second = read_identity().await?;
            let new_server_pid = second["pid"].as_u64().ok_or("Missing restarted server pid")?;
            let new_pty_pid = second["ptyPid"].as_u64().ok_or("Missing restarted pty pid")?;
            if new_server_pid == old_server_pid {
                Err("Expected restarted hub-server pid to change".into())
            } else if new_pty_pid != old_pty_pid {
                Err("Expected ptyhost pid to be preserved across restart".into())
            } else {
                Ok(())
            }
        } else {
            restart.map(|_| ())
        };
        if change(&mut child, false).await.is_err() {
            let _ = Command::new("taskkill")
                .args(["/PID", &old_pty_pid.to_string(), "/F"])
                .status();
        }
        if let Some(mut server) = child.take() {
            if matches!(server.try_wait(), Ok(None)) {
                let _ = server.kill();
            }
            let _ = server.wait();
        }
        check
    });
    if let Some(mut server) = child {
        if matches!(server.try_wait(), Ok(None)) {
            let _ = server.kill();
        }
        let _ = server.wait();
    }
    let _ = fs::remove_dir_all(&root);
    result.unwrap();
}

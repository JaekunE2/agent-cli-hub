use super::*;
use std::path::Path;
use std::process::{Command, Stdio};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
#[cfg(windows)]
const DETACHED_PROCESS: u32 = 0x0000_0008;

pub(crate) async fn run(c: &Client, a: &Args) -> Result<()> {
    match a.pos(0) {
        "close" => close(c, a).await,
        "harness" => harness(a),
        "notebook" | "nb" => notebook(c, a).await,
        "restart" => restart(c, a).await,
        _ => Err("지원하지 않는 lifecycle 명령입니다.".into()),
    }
}

pub(crate) fn build_close_body(target: &str, fallback_term: &str) -> Result<(String, V)> {
    let raw = if target.trim().is_empty() {
        fallback_term.trim()
    } else {
        target.trim()
    };
    let id = raw.strip_prefix("t:").unwrap_or(raw);
    if id.is_empty() || !id.chars().all(|ch| ch.is_ascii_digit()) {
        return Err("close takes t:<id> (only dashboard terminals can be closed)".into());
    }
    Ok((id.to_owned(), json!({ "id": id })))
}

async fn close(c: &Client, a: &Args) -> Result<()> {
    let (id, body) = build_close_body(a.pos(1), &c.term)?;
    let r = c.post("/api/term/close", body).await?;
    output(a, &r, &format!("closed t:{id}"));
    Ok(())
}

pub(crate) fn resolve_harness_dir(env_override: Option<&str>, cwd: &Path) -> Option<PathBuf> {
    if let Some(raw) = env_override {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            let p = PathBuf::from(trimmed);
            if p.is_dir() {
                return Some(std::path::absolute(&p).unwrap_or(p));
            }
        }
    }
    for rel in ["../research-harness", "research-harness"] {
        let cand = cwd.join(rel);
        if cand.is_dir() {
            return Some(std::path::absolute(&cand).unwrap_or(cand));
        }
    }
    None
}

fn harness(a: &Args) -> Result<()> {
    let env_override = env::var("CCD_HARNESS").ok();
    let cwd = a.cwd()?;
    let found = resolve_harness_dir(env_override.as_deref(), &cwd);
    let (v, summary) = match found {
        Some(dir) => {
            let config_exists = dir.join("config.json").is_file();
            let path_str = dir.to_string_lossy().into_owned();
            let summary = format!(
                "harness: {path_str} (config.json: {})",
                if config_exists { "present" } else { "missing" }
            );
            let v = json!({
                "ok": true,
                "found": true,
                "path": path_str,
                "configExists": config_exists,
            });
            (v, summary)
        }
        None => (
            json!({
                "ok": true,
                "found": false,
                "path": V::Null,
                "configExists": false,
            }),
            "research-harness not found (set CCD_HARNESS or place at ../research-harness)".into(),
        ),
    };
    output(a, &v, &summary);
    Ok(())
}

pub(crate) fn notebook_route(sub: &str) -> Result<(&'static str, &'static str)> {
    match sub {
        "" | "ls" | "list" => Ok(("GET", "/api/plugins/notebook/ls")),
        "status" => Ok(("GET", "/api/plugins/notebook/status")),
        "run" => Ok(("POST", "/api/plugins/notebook/run")),
        _ => Err("usage: ccd notebook [status|ls|run ...] [--json]".into()),
    }
}

async fn notebook(c: &Client, a: &Args) -> Result<()> {
    let sub = a.pos(1);
    let (method, route) = notebook_route(sub)?;
    let r = if method == "POST" {
        let rest: Vec<&str> = a.words.get(2..).unwrap_or(&[]).iter().map(String::as_str).collect();
        let body = json!({
            "id": a.pos(2),
            "args": rest,
        });
        c.post(route, body).await?
    } else {
        c.get(route).await?
    };
    let summary = match sub {
        "status" => {
            let st = text(&r["status"]);
            if st.is_empty() {
                r.to_string()
            } else {
                format!("notebook status: {st}")
            }
        }
        "run" => {
            let msg = text(&r["message"]);
            if msg.is_empty() {
                "notebook run requested".into()
            } else {
                msg.to_owned()
            }
        }
        _ => {
            let items = if r["notebooks"].is_array() {
                list(&r["notebooks"])
            } else {
                list(&r["items"])
            };
            if items.is_empty() {
                "(no notebooks)".into()
            } else {
                items
                    .iter()
                    .map(|item| {
                        let name = text(&item["displayName"]);
                        let id = text(&item["id"]);
                        if !id.is_empty() && !name.is_empty() {
                            format!("{id}  {name}")
                        } else if !name.is_empty() {
                            name.to_owned()
                        } else {
                            item.to_string()
                        }
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            }
        }
    };
    output(a, &r, &summary);
    Ok(())
}

fn hub_server_paths() -> Result<(PathBuf, PathBuf)> {
    let exe = env::current_exe().map_err(|_| "실행 파일 경로를 찾지 못했습니다.".to_owned())?;
    let server_name = if cfg!(windows) {
        "hub-server.exe"
    } else {
        "hub-server"
    };
    let server_exe = exe.with_file_name(server_name);
    let hub_root = client::hub_root()?;
    if !hub_root.join("public/index.html").is_file() {
        return Err("Missing hub/public/index.html. Set HUB_DIR to the Hub folder.".into());
    }
    Ok((server_exe, hub_root))
}

fn spawn_hub_server_detached(server_exe: &Path, hub_root: &Path) -> Result<u32> {
    if !server_exe.is_file() {
        return Err(format!(
            "hub-server 실행 파일을 찾을 수 없습니다: {}",
            server_exe.display()
        ));
    }
    let mut cmd = Command::new(server_exe);
    cmd.current_dir(hub_root).env("HUB_DIR",hub_root).env("CCD_NATIVE_RELAY","1")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS);
    }
    let child = cmd
        .spawn()
        .map_err(|e| format!("hub-server 시작 실패: {e}"))?;
    Ok(child.id())
}

pub(crate) async fn up(a: &Args) -> Result<()> {
    if env::var("CCD_BASE").is_ok_and(|s|!s.is_empty()){
        return Err("Use ccd up only with a local Hub.".into())
    }
    let port=env::var("CCD_PORT").unwrap_or_else(|_|"7777".into()).parse::<u16>()
        .ok().filter(|n|*n>0).ok_or("Invalid CCD_PORT")?;
    if env::var_os("CCD_PORT").is_none() && env::var("ACH_HOOK_PORT").is_ok_and(|v|v!="7777"){
        return Err("Set CCD_PORT explicitly for a custom Hub port.".into())
    }
    if tokio::net::TcpStream::connect(("127.0.0.1",port)).await.is_ok(){
        tokio::time::timeout(Duration::from_secs(5),Client::open()?.get("/api/overview")).await
            .map_err(|_|"Hub check timed out")??;
        let v = json!({ "ok": true, "alreadyRunning": true });
        output(a, &v, "dashboard already running");
        return Ok(());
    }
    let (server_exe, hub_root) = hub_server_paths()?;
    let pid = spawn_hub_server_detached(&server_exe, &hub_root)?;
    let ready=async {
        loop {
            tokio::time::sleep(Duration::from_millis(200)).await;
            if let Ok(client)=Client::open(){
                if client.get("/api/overview").await.is_ok(){break}
            }
        }
    };
    tokio::time::timeout(Duration::from_secs(20),ready).await
        .map_err(|_|"Hub did not become ready. Check the Hub directory and ports.")?;
    let v = json!({
        "ok": true,
        "alreadyRunning": false,
        "pid": pid,
        "exe": server_exe.to_string_lossy(),
    });
    output(a, &v, &format!("dashboard started (pid {pid})"));
    Ok(())
}

async fn restart(c: &Client, a: &Args) -> Result<()> {
    let force = a.has("force");
    let _ = c.post("/api/shutdown", json!({ "force": force })).await?;
    tokio::time::sleep(Duration::from_millis(400)).await;
    let (server_exe, hub_root) = hub_server_paths()?;
    let (spawned, pid) = if server_exe.is_file() {
        let pid = spawn_hub_server_detached(&server_exe, &hub_root)?;
        (true, Some(pid))
    } else {
        (false, None)
    };
    let v = json!({
        "ok": true,
        "restarted": true,
        "force": force,
        "spawned": spawned,
        "pid": pid,
    });
    output(a, &v, "dashboard restarted");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn close_body_builder() {
        let (id, body) = build_close_body("t:42", "7").unwrap();
        assert_eq!(id, "42");
        assert_eq!(body, json!({ "id": "42" }));

        let (id2, body2) = build_close_body("", "9").unwrap();
        assert_eq!(id2, "9");
        assert_eq!(body2, json!({ "id": "9" }));

        let (id3, body3) = build_close_body("15", "").unwrap();
        assert_eq!(id3, "15");
        assert_eq!(body3, json!({ "id": "15" }));

        assert!(build_close_body("", "").is_err());
        assert!(build_close_body("abc", "7").is_err());
    }

    #[test]
    fn harness_path_resolution() {
        let base = std::env::temp_dir().join(format!("ccd-harness-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let cwd = base.join("hub");
        let sibling = base.join("research-harness");
        let local = cwd.join("research-harness");
        let custom = base.join("custom-harness");
        fs::create_dir_all(&cwd).unwrap();

        assert!(resolve_harness_dir(None, &cwd).is_none());

        fs::create_dir_all(&local).unwrap();
        assert_eq!(
            resolve_harness_dir(None, &cwd).unwrap(),
            std::path::absolute(&local).unwrap()
        );

        fs::create_dir_all(&sibling).unwrap();
        assert_eq!(
            resolve_harness_dir(None, &cwd).unwrap(),
            std::path::absolute(&sibling).unwrap()
        );

        fs::create_dir_all(&custom).unwrap();
        assert_eq!(
            resolve_harness_dir(Some(custom.to_str().unwrap()), &cwd).unwrap(),
            std::path::absolute(&custom).unwrap()
        );

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn notebook_routes() {
        assert_eq!(notebook_route("").unwrap(), ("GET", "/api/plugins/notebook/ls"));
        assert_eq!(notebook_route("ls").unwrap(), ("GET", "/api/plugins/notebook/ls"));
        assert_eq!(notebook_route("status").unwrap(), ("GET", "/api/plugins/notebook/status"));
        assert_eq!(notebook_route("run").unwrap(), ("POST", "/api/plugins/notebook/run"));
        assert!(notebook_route("unknown").is_err());
    }
}

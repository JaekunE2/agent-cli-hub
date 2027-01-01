use super::*;
use axum::response::{IntoResponse, Response};

const MAX_PATH_LEN: usize = 512;
const MAX_DIRS: usize = 200;
const LS_TIMEOUT_SECS: u64 = 10;

pub fn diagnose_ssh_error(raw: &str) -> (&'static str, &'static str) {
    const MESSAGES: &[(&str,&str)] = &[
        ("sftp_only","SFTP 전용 서버에서는 폴더를 탐색하거나 원격 CLI를 실행할 수 없습니다. SSH 셸을 지원하는 서버를 선택하세요."),
        ("missing_cli","SSH 클라이언트를 찾을 수 없습니다. OpenSSH 설치 상태를 확인하세요."),
        ("host_key_failed","호스트 키 검증에 실패했습니다. known_hosts 등록 상태를 확인하세요."),
        ("timeout","원격 서버 연결 시간이 초과되었습니다. 네트워크와 방화벽을 확인하세요."),
        ("connection_refused","원격 서버가 연결을 거부했습니다. SSH 포트와 sshd 실행 상태를 확인하세요."),
        ("unreachable","원격 서버에 도달할 수 없습니다. 호스트 주소(DNS)와 네트워크 연결을 확인하세요."),
        ("ssh_failed","원격 서버 연결에 실패했습니다. SSH 주소, known_hosts 등록 및 인증 정보를 확인하세요."),
        ("auth_failed","SSH 인증에 실패했습니다. 사용자명, SSH 키 또는 비밀번호를 확인하세요."),
        ("connection_closed","원격 서버와의 연결이 예기치 않게 종료되었습니다."),
    ];
    let code = ssh_code(raw);
    MESSAGES.iter().copied().find(|(_,msg)|raw==*msg)
        .or_else(||MESSAGES.iter().copied().find(|(key,_)|code==*key))
        .expect("known SSH error code")
}
fn ssh_code(raw:&str)->&'static str {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("this service allows sftp connections only") || lower.contains("sftp-only server") {
        return "sftp_only";
    }
    if lower.contains("openssh")
        || lower.contains("ssh.exe")
        || lower.contains("command not found")
        || lower.contains("클라이언트를 확인")
        || (lower.contains("ssh") && lower.contains("no such file"))
    {
        return "missing_cli";
    }
    if lower.contains("host key verification failed")
        || lower.contains("remote host identification has changed")
        || lower.contains("offending key")
        || lower.contains("hostkey")
        || lower.contains("rejectpolicy")
        || lower.contains("not found in known_hosts")
    {
        return "host_key_failed";
    }
    if lower.contains("timed out")
        || lower.contains("timeout")
        || lower.contains("제시간에 응답하지")
    {
        return "timeout";
    }
    if lower.contains("connection refused")
        || lower.contains("econnrefused")
        || lower.contains("refused")
    {
        return "connection_refused";
    }
    if lower.contains("could not resolve hostname")
        || lower.contains("name or service not known")
        || lower.contains("temporary failure in name resolution")
        || lower.contains("nodename nor servname")
        || lower.contains("getaddrinfo")
        || lower.contains("no route to host")
        || lower.contains("network is unreachable")
        || lower.contains("host is unreachable")
        || lower.contains("unreachable")
        || lower.contains("dns")
    {
        return "unreachable";
    }
    // Generic ssh::OFFLINE mentions "인증 정보"; classify it as ssh_failed instead of auth_failed.
    if raw.contains("known_hosts 등록 및 인증 정보") {
        return "ssh_failed";
    }
    if lower.contains("permission denied")
        || lower.contains("authentication failed")
        || lower.contains("auth fail")
        || lower.contains("publickey")
        || lower.contains("bad password")
        || lower.contains("incorrect password")
        || lower.contains("invalid credentials")
        || lower.contains("unauthorized")
        || lower.contains("password")
        || lower.contains("키 파일")
        || lower.contains("인증")
    {
        return "auth_failed";
    }
    if lower.contains("connection reset")
        || lower.contains("broken pipe")
        || lower.contains("connection closed")
        || lower.contains("kex_exchange_identification")
        || lower.contains("banner exchange")
    {
        return "connection_closed";
    }
    "ssh_failed"
}

pub(crate) fn validate_path(raw: &str) -> std::result::Result<String, &'static str> {
    if raw.is_empty() {
        return Ok("~".into());
    }
    if raw.len() > MAX_PATH_LEN {
        return Err("경로가 너무 깁니다(최대 512자).");
    }
    if raw
        .bytes()
        .any(|b| b == 0 || b < 0x20 || b == 0x7f)
        || raw.chars().any(char::is_control)
    {
        return Err("경로에 허용되지 않는 제어 문자가 포함되어 있습니다.");
    }
    if raw.chars().any(|c| {
        matches!(
            c,
            '`' | '$' | ';' | '|' | '&' | '>' | '<' | '(' | ')' | '\n' | '\r' | '\\'
        )
    }) {
        return Err("경로에 허용되지 않는 특수 문자가 포함되어 있습니다.");
    }
    if raw.starts_with('-') {
        return Err("경로는 '-'로 시작할 수 없습니다.");
    }
    if raw != "~" && !raw.starts_with("~/") && !raw.starts_with('/') {
        return Err("경로는 '~', '~/...' 또는 '/'로 시작해야 합니다.");
    }
    if raw.split('/').any(|seg| seg == "..") {
        return Err("상위 경로('..') 이동은 허용되지 않습니다.");
    }
    let normalized = if raw.len() > 1 {
        raw.trim_end_matches('/')
    } else {
        raw
    };
    if normalized.is_empty() {
        Ok("/".into())
    } else {
        Ok(normalized.to_owned())
    }
}

fn parent_path(current: &str) -> Option<String> {
    let trimmed = if current.len() > 1 {
        current.trim_end_matches('/')
    } else {
        current
    };
    if trimmed.is_empty() || trimmed == "/" {
        return None;
    }
    match trimmed.rsplit_once('/') {
        Some(("", _)) => Some("/".into()),
        Some((p, _)) if !p.is_empty() => Some(p.to_owned()),
        _ => None,
    }
}

fn build_script(target_path: &str) -> String {
    let quoted = ssh::path(target_path);
    format!(
        "d={quoted}; cd -- \"$d\" 2>/dev/null || exit 3; printf '__HUB_PWD__=%s\\n' \"$(pwd -P)\"; n=0; for e in */ .*/; do case \"$e\" in ./|../|'*/'|'.*/') continue;; esac; [ -d \"$e\" ] || continue; if [ \"$n\" -ge {MAX_DIRS} ]; then printf '__HUB_TRUNCATED__=1\\n'; break; fi; e=${{e%/}}; printf '__HUB_DIR__=%s\\n' \"$e\"; n=$((n+1)); done"
    )
}

fn parse_listing(raw: &str) -> Option<(String, Option<String>, Vec<String>, bool)> {
    let mut resolved = None;
    let mut dirs = Vec::new();
    let mut truncated = false;
    for line in raw.lines() {
        let line = line.trim_end_matches('\r');
        if let Some(p) = line.strip_prefix("__HUB_PWD__=") {
            if !p.is_empty()
                && p.len() <= 4096
                && p.starts_with('/')
                && !p.chars().any(char::is_control)
            {
                resolved = Some(p.to_owned());
            }
        } else if let Some(d) = line.strip_prefix("__HUB_DIR__=") {
            if d.is_empty()
                || d == "."
                || d == ".."
                || d.contains('/')
                || d.len() > 255
                || d.chars().any(char::is_control)
            {
                continue;
            }
            if dirs.len() < MAX_DIRS {
                dirs.push(d.to_owned());
            } else {
                truncated = true;
            }
        } else if line == "__HUB_TRUNCATED__=1" {
            truncated = true;
        }
    }
    let path = resolved?;
    dirs.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()).then_with(|| a.cmp(b)));
    dirs.dedup();
    let parent = parent_path(&path);
    Some((path, parent, dirs, truncated))
}

fn browse_error(status: Code, error_code: &'static str, msg: &'static str) -> Reply {
    (
        status,
        Json(json!({
            "ok": false,
            "errorCode": error_code,
            "error": msg,
            "delivery": "not-sent"
        })),
    )
}

fn execute_list(host_id: &str, raw_path: &str) -> Reply {
    let target = match validate_path(raw_path) {
        Ok(p) => p,
        Err(msg) => return browse_error(Code::BAD_REQUEST, "invalid_path", msg),
    };
    let s = match servers::find(host_id) {
        Ok(v) => v,
        Err(e) => return error(e),
    };
    if s["remoteCliEnabled"] == false {
        return error(NO);
    }
    if let Err(e) = registry::validate::server(&s) {
        return error(e);
    }
    let script = build_script(&target);
    let out = match ssh::execute(&s, &script, LS_TIMEOUT_SECS) {
        Ok(v) => v,
        Err((status, msg)) => {
            let (err_code, diagnosed) = diagnose_ssh_error(msg);
            return browse_error(status, err_code, diagnosed);
        }
    };
    match parse_listing(&out) {
        Some((path, parent, dirs, truncated)) => (
            Code::OK,
            Json(json!({
                "ok": true,
                "hostId": host_id,
                "path": path,
                "parent": parent,
                "dirs": dirs,
                "truncated": truncated
            })),
        ),
        None => browse_error(
            Code::BAD_GATEWAY,
            "invalid_response",
            "원격 디렉터리 목록을 해석하지 못했습니다.",
        ),
    }
}

pub async fn list(headers: HeaderMap, Json(b): Json<V>) -> Response {
    if !sessions::local(&headers) {
        return error(NO).into_response();
    }
    if !b.is_object() || b.to_string().len() > 8192 {
        return error(BAD).into_response();
    }
    let host_id = match b.get("hostId").and_then(V::as_str) {
        Some(id) if !id.is_empty() => id.to_owned(),
        _ => return error(BAD).into_response(),
    };
    let raw_path = match b.get("path") {
        None | Some(V::Null) => String::new(),
        Some(V::String(s)) => s.clone(),
        Some(_) => {
            return browse_error(
                Code::BAD_REQUEST,
                "invalid_path",
                "경로는 문자열이어야 합니다.",
            )
            .into_response()
        }
    };
    let reply = tokio::task::spawn_blocking(move || execute_list(&host_id, &raw_path))
        .await
        .unwrap_or_else(|_| error(IO));
    reply.into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_safe_paths_and_defaults_home() {
        assert_eq!(validate_path("").unwrap(), "~");
        assert_eq!(validate_path("~").unwrap(), "~");
        assert_eq!(validate_path("~/projects").unwrap(), "~/projects");
        assert_eq!(validate_path("~/projects/").unwrap(), "~/projects");
        assert_eq!(validate_path("/").unwrap(), "/");
        assert_eq!(validate_path("/home/alice/my work/").unwrap(), "/home/alice/my work");
        assert_eq!(validate_path("/data/한글폴더").unwrap(), "/data/한글폴더");
    }

    #[test]
    fn rejects_shell_injection_control_chars_traversal_and_oversized_paths() {
        let bad_cases = [
            "~/a;id",
            "~/$(whoami)",
            "~/`id`",
            "/tmp|cat /etc/passwd",
            "/tmp&&rm -rf /",
            "/tmp>out",
            "/tmp<in",
            "/tmp/(sub)",
            "/tmp/a\nb",
            "/tmp/a\rb",
            "/tmp/a\tb",
            "/tmp/a\0b",
            "/tmp\\sub",
            "-rf",
            "relative/path",
            "~/../etc",
            "/home/alice/../../etc",
        ];
        for bad in bad_cases {
            assert!(validate_path(bad).is_err(), "expected rejection for {bad:?}");
        }
        let too_long = format!("/{}", "a".repeat(MAX_PATH_LEN));
        assert!(validate_path(&too_long).is_err());
    }

    #[test]
    fn diagnoses_ssh_errors_in_korean_without_leaking_secrets() {
        let secret = "sk-supersecret1234567890abcdef";
        let password = "MyRealPassword!99";
        let cases = [
            (
                format!("Permission denied (publickey,password). password={password} {secret}"),
                "auth_failed",
            ),
            (
                format!("Authentication failed for user; token={secret}"),
                "auth_failed",
            ),
            ("ssh: connect to host box port 22: Connection timed out".into(), "timeout"),
            ("원격 서버에서 제시간에 응답하지 않았습니다.".into(), "timeout"),
            (
                "ssh: Could not resolve hostname unknown.example: Name or service not known".into(),
                "unreachable",
            ),
            ("ssh: connect to host 10.0.0.2 port 22: No route to host".into(), "unreachable"),
            (
                "ssh: connect to host 10.0.0.2 port 2222: Connection refused".into(),
                "connection_refused",
            ),
            ("This service allows sftp connections only.".into(), "sftp_only"),
            ("Host key verification failed.".into(), "host_key_failed"),
            ("REMOTE HOST IDENTIFICATION HAS CHANGED!".into(), "host_key_failed"),
            ("운영 체제의 OpenSSH 클라이언트를 확인하세요.".into(), "missing_cli"),
            ("SSH 주소, known_hosts 등록 및 인증 정보를 확인하세요.".into(), "ssh_failed"),
        ];
        for (raw, expected_code) in cases {
            let (code, msg) = diagnose_ssh_error(&raw);
            assert_eq!(code, expected_code, "raw={raw}");
            assert!(!msg.is_empty());
            assert_eq!(diagnose_ssh_error(msg),(code,msg));
            assert!(!msg.contains(secret));
            assert!(!msg.contains(password));
        }
    }

    #[test]
    fn builds_quoted_script_and_parses_listing() {
        let script = build_script("~/my dir");
        assert!(script.contains("d=\"$HOME\"/'my dir';"));
        assert!(script.contains("cd -- \"$d\""));
        assert!(script.contains("-ge 200"));

        let out = concat!(
            "__HUB_PWD__=/home/alice/work\n",
            "__HUB_DIR__=zeta\n",
            "__HUB_DIR__=Alpha\n",
            "__HUB_DIR__=.\n",
            "__HUB_DIR__=..\n",
            "__HUB_DIR__=bad/name\n",
            "__HUB_DIR__=bad\u{0007}name\n",
        );
        let (path, parent, dirs, truncated) = parse_listing(out).unwrap();
        assert_eq!(path, "/home/alice/work");
        assert_eq!(parent.as_deref(), Some("/home/alice"));
        assert_eq!(dirs, vec!["Alpha", "zeta"]);
        assert!(!truncated);

        assert_eq!(parent_path("/"), None);
        assert_eq!(parent_path("/home").as_deref(), Some("/"));
        assert_eq!(parent_path("/home/alice/").as_deref(), Some("/home"));
    }
}

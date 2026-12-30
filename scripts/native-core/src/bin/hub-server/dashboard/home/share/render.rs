use super::store::ShareStore;
use jiff::{tz::TimeZone, Timestamp};
use regex::Regex;
use serde_json::{json, Map, Value as V};
use std::fs;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::LazyLock;

static EXTRA_SECRET_PATTERNS: LazyLock<Vec<(Regex, &'static str)>> = LazyLock::new(|| {
    [
        (
            r"(?s)-----BEGIN [A-Z0-9 ]+PRIVATE KEY-----.*?-----END [A-Z0-9 ]+PRIVATE KEY-----",
            "[REDACTED_PRIVATE_KEY]",
        ),
        (r"\bsk-ant-[A-Za-z0-9_-]{16,}\b", "[REDACTED_KEY]"),
        (r"\bAIza[0-9A-Za-z_-]{30,45}\b", "[REDACTED_KEY]"),
        (r"\bgh[opusr]_[A-Za-z0-9_]{20,}\b", "[REDACTED_GH_TOKEN]"),
        (r"\bgithub_pat_[A-Za-z0-9_]{20,}\b", "[REDACTED_GH_TOKEN]"),
        (r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b", "[REDACTED_SLACK_TOKEN]"),
    ]
    .into_iter()
    .map(|(p, r)| (Regex::new(p).unwrap(), r))
    .collect()
});

static WIN_USER_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"[A-Za-z]:\\Users\\[^\\/:*?"<>|\s]+"#).unwrap());
static MAC_USER_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"/Users/[^/\s]+").unwrap());
static LINUX_USER_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"/home/[^/\s]+").unwrap());

static INLINE_CODE_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"`([^`\n]+)`").unwrap());
static INLINE_BOLD_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\*\*([^*\n]+)\*\*").unwrap());
static INLINE_LINK_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[([^\]]+)\]\((https?://[^\s)]+)\)").unwrap());
static FENCE_LANG_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[a-zA-Z0-9_+-]{1,20}$").unwrap());
static GIST_ID_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)gist\.github\.com/(?:[^/\s]+/)?([a-f0-9]{16,40})").unwrap());

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn truncate_chars(s: &str, max: usize) -> &str {
    match s.char_indices().nth(max) {
        Some((idx, _)) => &s[..idx],
        None => s,
    }
}

fn random_hex_6() -> Result<String, String> {
    let mut buf = [0u8; 6];
    getrandom::fill(&mut buf).map_err(|e| format!("난수 생성 실패: {e}"))?;
    let mut out = String::with_capacity(12);
    for b in buf {
        out.push_str(&format!("{b:02x}"));
    }
    Ok(out)
}

fn escape_html(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for ch in s.chars() {
        match ch {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(ch),
        }
    }
    out
}

pub(super) fn sanitize_share_text(text: &str, extra_secrets: &[&str], mask_paths: bool) -> String {
    let mut out = crate::redaction::clean(text, "");
    for (re, rep) in EXTRA_SECRET_PATTERNS.iter() {
        out = re.replace_all(&out, *rep).into_owned();
    }
    for secret in extra_secrets {
        if secret.len() >= 12 {
            out = out.replace(secret, "[REDACTED_HUB_TOKEN]");
        }
    }
    if mask_paths {
        for var in ["USERPROFILE", "HOME"] {
            if let Ok(home) = std::env::var(var) {
                if home.len() > 3 {
                    out = out.replace(&home, "~");
                    let slash_home = home.replace('\\', "/");
                    if slash_home != home {
                        out = out.replace(&slash_home, "~");
                    }
                }
            }
        }
        out = WIN_USER_RE.replace_all(&out, "~").into_owned();
        out = MAC_USER_RE.replace_all(&out, "~").into_owned();
        out = LINUX_USER_RE.replace_all(&out, "~").into_owned();
    }
    out
}

fn parse_nonzero_ms(v: Option<&V>) -> Option<i64> {
    let val = v?;
    let n = if let Some(i) = val.as_i64() {
        i as f64
    } else if let Some(f) = val.as_f64() {
        f
    } else if let Some(s) = val.as_str() {
        s.parse::<f64>().ok()?
    } else {
        return None;
    };
    if n.is_finite() && n != 0.0 {
        Some(n as i64)
    } else {
        None
    }
}

fn is_truthy_json(v: &V) -> bool {
    match v {
        V::Null => false,
        V::Bool(b) => *b,
        V::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
        V::String(s) => !s.is_empty(),
        V::Array(_) | V::Object(_) => true,
    }
}

pub(super) fn sanitize_payload(raw: &V, extra_secrets: &[&str], mask_paths: bool) -> V {
    let mut filtered = Vec::new();
    if let Some(arr) = raw.get("messages").and_then(V::as_array) {
        for m in arr {
            let role = m
                .get("role")
                .and_then(V::as_str)
                .unwrap_or("")
                .to_lowercase();
            if !matches!(role.as_str(), "user" | "assistant" | "system") {
                continue;
            }
            let text = m.get("text").and_then(V::as_str).unwrap_or("");
            if text.trim().is_empty() {
                continue;
            }
            filtered.push((role, text, m.get("ts")));
        }
    }
    let start = filtered.len().saturating_sub(200);
    let messages: Vec<V> = filtered[start..]
        .iter()
        .map(|(role, text, ts_opt)| {
            let mut msg = Map::new();
            msg.insert("role".into(), json!(role));
            msg.insert(
                "text".into(),
                json!(sanitize_share_text(
                    truncate_chars(text, 24_000),
                    extra_secrets,
                    mask_paths
                )),
            );
            if let Some(ts_val) = ts_opt {
                if is_truthy_json(ts_val) {
                    match parse_nonzero_ms(Some(ts_val)) {
                        Some(ms) => {
                            msg.insert("ts".into(), json!(ms));
                        }
                        None => {
                            msg.insert("ts".into(), V::Null);
                        }
                    }
                }
            }
            V::Object(msg)
        })
        .collect();

    let diff_raw = raw
        .get("diff")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .map(|s| truncate_chars(s, 60_000));
    let diff_stat_raw = raw
        .get("diffStat")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .map(|s| truncate_chars(s, 8_000));
    let title_raw = raw
        .get("title")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or("공유된 세션");
    let agent = truncate_chars(raw.get("agent").and_then(V::as_str).unwrap_or(""), 32);
    let now = now_ms();
    let created_at = parse_nonzero_ms(raw.get("createdAt")).unwrap_or(now);
    let updated_at = parse_nonzero_ms(raw.get("updatedAt")).unwrap_or(now);

    let mut obj = Map::new();
    obj.insert("version".into(), json!(1));
    obj.insert(
        "title".into(),
        json!(sanitize_share_text(
            truncate_chars(title_raw, 140),
            extra_secrets,
            mask_paths
        )),
    );
    obj.insert("agent".into(), json!(agent));
    obj.insert("messageCount".into(), json!(messages.len()));
    obj.insert("createdAt".into(), json!(created_at));
    obj.insert("updatedAt".into(), json!(updated_at));
    obj.insert("sanitized".into(), json!(true));
    obj.insert("messages".into(), V::Array(messages));
    if let Some(ds) = diff_stat_raw {
        obj.insert(
            "diffStat".into(),
            json!(sanitize_share_text(ds, extra_secrets, mask_paths)),
        );
    }
    if let Some(d) = diff_raw {
        obj.insert(
            "diff".into(),
            json!(sanitize_share_text(d, extra_secrets, mask_paths)),
        );
    }
    V::Object(obj)
}

fn render_inline_markdown(escaped: &str) -> String {
    let s = INLINE_CODE_RE.replace_all(escaped, "<code>$1</code>");
    let s = INLINE_BOLD_RE.replace_all(&s, "<strong>$1</strong>");
    INLINE_LINK_RE
        .replace_all(&s, r#"<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>"#)
        .into_owned()
}

fn render_lite_markdown(text: &str) -> String {
    let mut html = String::new();
    for (i, part) in text.split("```").enumerate() {
        if i % 2 == 1 {
            let code = match part.find('\n') {
                Some(nl) if FENCE_LANG_RE.is_match(part[..nl].trim()) => &part[nl + 1..],
                _ => part,
            };
            let code = code.strip_suffix('\n').unwrap_or(code);
            html.push_str(r#"<pre class="code"><code>"#);
            html.push_str(&escape_html(code));
            html.push_str("</code></pre>");
        } else {
            let escaped = escape_html(part);
            let mut lines = escaped.split('\n');
            if let Some(first) = lines.next() {
                html.push_str(&render_inline_markdown(first));
                for line in lines {
                    html.push_str("<br>");
                    html.push_str(&render_inline_markdown(line));
                }
            }
        }
    }
    html
}

fn ts_text(ts: Option<&V>) -> String {
    let Some(ms) = parse_nonzero_ms(ts) else {
        return String::new();
    };
    let Ok(instant) = Timestamp::from_millisecond(ms) else {
        return String::new();
    };
    let dt = TimeZone::system().to_datetime(instant);
    format!(
        "{}. {}. {}. {:02}:{:02}:{:02}",
        dt.year(),
        dt.month(),
        dt.day(),
        dt.hour(),
        dt.minute(),
        dt.second()
    )
}

fn role_label(role: &str, agent: &str) -> String {
    match role {
        "user" => "사용자".to_string(),
        "assistant" => {
            if !agent.is_empty() {
                agent.to_uppercase()
            } else {
                "AI".to_string()
            }
        }
        _ => "시스템".to_string(),
    }
}

pub(super) fn render_share_html(payload: &V) -> String {
    let title = payload.get("title").and_then(V::as_str).unwrap_or("");
    let agent = payload.get("agent").and_then(V::as_str).unwrap_or("");
    let messages = payload
        .get("messages")
        .and_then(V::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let message_count = payload
        .get("messageCount")
        .and_then(V::as_u64)
        .unwrap_or(messages.len() as u64);
    let diff = payload
        .get("diff")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty());
    let diff_stat = payload
        .get("diffStat")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty());

    let msg_html = messages
        .iter()
        .map(|m| {
            let role = m.get("role").and_then(V::as_str).unwrap_or("");
            let text = m.get("text").and_then(V::as_str).unwrap_or("");
            let label = role_label(role, agent);
            let ts = ts_text(m.get("ts"));
            format!(
                r#"<article class="msg msg-{}">
      <div class="msg-hd"><span class="role">{}</span><span class="ts">{}</span></div>
      <div class="msg-bd">{}</div>
    </article>"#,
                escape_html(role),
                escape_html(&label),
                escape_html(&ts),
                render_lite_markdown(text),
            )
        })
        .collect::<Vec<_>>()
        .join("\n");

    let main_body = if msg_html.is_empty() {
        r#"<p class="meta">표시할 메시지가 없습니다.</p>"#.to_string()
    } else {
        msg_html
    };

    let diff_html = if diff.is_some() || diff_stat.is_some() {
        let stat_block = diff_stat
            .map(|ds| format!(r#"<pre class="diff-stat">{}</pre>"#, escape_html(ds)))
            .unwrap_or_default();
        let diff_block = diff
            .map(|d| format!(r#"<pre class="diff-pre">{}</pre>"#, escape_html(d)))
            .unwrap_or_default();
        format!(
            r#"<details class="diff-sec">
      <summary>Git 변경 내역 포함</summary>
      {stat_block}
      {diff_block}
    </details>"#
        )
    } else {
        String::new()
    };

    let agent_badge = if !agent.is_empty() {
        format!(
            r#"<span class="badge">{}</span>"#,
            escape_html(&agent.to_uppercase())
        )
    } else {
        String::new()
    };
    let updated_text = escape_html(&ts_text(payload.get("updatedAt")));
    let title_esc = escape_html(title);

    format!(
        r#"<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>{title_esc} — Agent CLI Hub Snapshot</title>
<style>
:root{{--bg:#0f1117;--card:#171a23;--line:#262b3a;--tx:#e8ecf4;--sub:#9aa4b8;--acc:#5b8cff;--user:#1e2638;--ok:#34d399}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--tx);font:14px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}}
.wrap{{max-width:900px;margin:0 auto;padding:24px 16px 48px}}
header{{border-bottom:1px solid var(--line);padding-bottom:16px;margin-bottom:20px}}
h1{{font-size:20px;margin:0 0 8px;word-break:break-word}}
.meta{{display:flex;gap:8px;flex-wrap:wrap;color:var(--sub);font-size:12px;align-items:center}}
.badge{{padding:2px 8px;border-radius:999px;background:#1e2433;border:1px solid var(--line);color:var(--tx)}}
.badge.ok{{border-color:rgba(52,211,153,.4);color:var(--ok)}}
.msg{{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin-bottom:12px}}
.msg-user{{background:var(--user);border-color:#2d3a57}}
.msg-hd{{display:flex;justify-content:space-between;font-size:12px;color:var(--sub);margin-bottom:6px}}
.role{{font-weight:600;color:var(--tx)}}
.msg-bd{{word-break:break-word;overflow-wrap:anywhere}}
.msg-bd a{{color:var(--acc)}}
.msg-bd code{{background:#0b0d13;padding:1px 5px;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12.5px}}
pre.code,pre.diff-pre,pre.diff-stat{{background:#0b0d13;border:1px solid var(--line);border-radius:8px;padding:10px 12px;overflow:auto;font:12.5px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;margin:8px 0}}
pre.code code{{background:transparent;padding:0}}
.diff-sec{{margin-top:20px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:10px 14px}}
.diff-sec summary{{cursor:pointer;font-weight:600}}
footer{{margin-top:28px;color:var(--sub);font-size:12px;text-align:center}}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <h1>{title_esc}</h1>
    <div class="meta">
      {agent_badge}
      <span class="badge ok">시크릿 자동 마스킹 적용됨</span>
      <span>메시지 {message_count}개</span>
      <span>생성 {updated_text}</span>
    </div>
  </header>
  <main>{main_body}</main>
  {diff_html}
  <footer>Agent CLI Hub · 오프라인 스냅샷 (외부 전송·인바운드 노출 없음)</footer>
</div>
</body>
</html>"#
    )
}

pub(super) fn render_share_markdown(payload: &V) -> String {
    let title = payload.get("title").and_then(V::as_str).unwrap_or("");
    let agent = payload.get("agent").and_then(V::as_str).unwrap_or("");
    let messages = payload
        .get("messages")
        .and_then(V::as_array)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    let message_count = payload
        .get("messageCount")
        .and_then(V::as_u64)
        .unwrap_or(messages.len() as u64);
    let agent_seg = if !agent.is_empty() {
        format!("에이전트: {} · ", agent.to_uppercase())
    } else {
        String::new()
    };

    let mut lines = vec![
        format!("# {title}"),
        String::new(),
        format!(
            "> Agent CLI Hub 공유 스냅샷 · {agent_seg}메시지 {message_count}개 · 시크릿 자동 마스킹 적용됨"
        ),
        String::new(),
    ];

    for m in messages {
        let role = m.get("role").and_then(V::as_str).unwrap_or("");
        let text = m.get("text").and_then(V::as_str).unwrap_or("");
        lines.push(format!("### {}", role_label(role, agent)));
        lines.push(String::new());
        lines.push(text.to_string());
        lines.push(String::new());
    }

    let diff_stat = payload
        .get("diffStat")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty());
    let diff = payload
        .get("diff")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty());
    if diff_stat.is_some() || diff.is_some() {
        lines.push("---".to_string());
        lines.push(String::new());
        lines.push("## Git 변경 내역".to_string());
        lines.push(String::new());
        if let Some(ds) = diff_stat {
            lines.push("```".to_string());
            lines.push(ds.to_string());
            lines.push("```".to_string());
            lines.push(String::new());
        }
        if let Some(d) = diff {
            lines.push("```diff".to_string());
            lines.push(d.to_string());
            lines.push("```".to_string());
            lines.push(String::new());
        }
    }

    lines.join("\n")
}

pub(super) fn extract_gist_id(url: &str) -> Option<String> {
    GIST_ID_RE
        .captures(url)
        .and_then(|c| c.get(1))
        .map(|m| m.as_str().to_string())
}

fn with_temp_file<T>(
    name: &str,
    content: &str,
    f: impl FnOnce(&Path) -> Result<T, String>,
) -> Result<T, String> {
    let dir = tempfile::Builder::new()
        .prefix("hub-share-")
        .tempdir()
        .map_err(|e| format!("임시 디렉터리 생성 실패: {e}"))?;
    let file = dir.path().join(name);
    fs::write(&file, content.as_bytes()).map_err(|e| format!("임시 파일 쓰기 실패: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&file, fs::Permissions::from_mode(0o600));
    }
    f(&file)
}

fn gh_exec(args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("gh");
    cmd.args(args)
        .stdin(Stdio::null())
        .env("GH_PROMPT_DISABLED", "1")
        .env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let output = cmd.output().map_err(|e| format!("gh 실행 실패: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        let detail = if !stderr.is_empty() { stderr } else { stdout };
        return Err(if detail.is_empty() {
            format!(
                "gh 명령이 실패했습니다 (종료 코드 {:?})",
                output.status.code()
            )
        } else {
            detail
        });
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

fn require_gist_record(store: &ShareStore, share_id: &str) -> Result<(V, String), String> {
    let rec = store
        .get(share_id)
        .ok_or_else(|| "공유 Gist 기록을 찾을 수 없습니다.".to_string())?;
    let is_gist = rec.get("kind").and_then(V::as_str) == Some("gist");
    let gist_id = rec
        .get("gistId")
        .and_then(V::as_str)
        .filter(|s| !s.is_empty())
        .map(str::to_string);
    match (is_gist, gist_id) {
        (true, Some(id)) => Ok((rec, id)),
        _ => Err("공유 Gist 기록을 찾을 수 없습니다.".to_string()),
    }
}

pub(super) fn publish_gist(
    store: &ShareStore,
    session_key: &str,
    payload: &V,
    desc: &str,
) -> Result<V, String> {
    let md = render_share_markdown(payload);
    let title = payload
        .get("title")
        .and_then(V::as_str)
        .unwrap_or("Agent CLI Hub session");
    let raw_desc = if desc.is_empty() { title } else { desc };
    let description = truncate_chars(raw_desc, 180);

    let url = with_temp_file("session.md", &md, |file| {
        let file_str = file.to_string_lossy().into_owned();
        // NEVER pass --public: always create a secret (unlisted) gist.
        let stdout = gh_exec(&["gist", "create", "--desc", description, &file_str])?;
        let found = stdout
            .lines()
            .map(str::trim)
            .find(|l| l.starts_with("https://"))
            .unwrap_or("")
            .to_string();
        Ok(found)
    })?;

    let gist_id = extract_gist_id(&url)
        .ok_or_else(|| "Secret Gist URL을 확인하지 못했습니다.".to_string())?;
    let now = now_ms();
    let record = json!({
        "id": format!("gist-{}", random_hex_6()?),
        "kind": "gist",
        "sessionKey": session_key,
        "title": payload.get("title").and_then(V::as_str).unwrap_or(""),
        "gistId": gist_id,
        "url": url,
        "createdAt": now,
        "updatedAt": now,
    });
    Ok(store.upsert(record))
}

pub(super) fn update_gist(store: &ShareStore, share_id: &str, payload: &V) -> Result<V, String> {
    let (rec, gist_id) = require_gist_record(store, share_id)?;
    let md = render_share_markdown(payload);
    with_temp_file("session.md", &md, |file| {
        let file_str = file.to_string_lossy().into_owned();
        gh_exec(&["gist", "edit", &gist_id, "-a", &file_str])?;
        Ok(())
    })?;
    let mut map = rec.as_object().cloned().unwrap_or_default();
    map.insert(
        "title".into(),
        json!(payload.get("title").and_then(V::as_str).unwrap_or("")),
    );
    map.insert("updatedAt".into(), json!(now_ms()));
    Ok(store.upsert(V::Object(map)))
}

pub(super) fn delete_gist(store: &ShareStore, share_id: &str) -> Result<V, String> {
    let (_, gist_id) = require_gist_record(store, share_id)?;
    gh_exec(&["gist", "delete", &gist_id, "--yes"])?;
    store.remove(share_id);
    Ok(json!({
        "ok": true,
        "id": share_id,
        "gistId": gist_id,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_masks_secrets_and_paths() {
        let sample = concat!(
            "-----BEGIN RSA PRIVATE KEY-----\nabc\n-----END RSA PRIVATE KEY-----\n",
            "sk-ant-api03-1234567890abcdefghij\n",
            "AIzaSyA123456789012345678901234567890\n",
            "ghp_1234567890abcdefghij1234\n",
            "github_pat_1234567890abcdefghij1234\n",
            "xoxb-1234567890-abcdef\n",
            "custom=supersecrettoken123\n",
            "win C:\\Users\\alice\\proj mac /Users/alice/proj nix /home/alice/proj"
        );
        let cleaned = sanitize_share_text(sample, &["supersecrettoken123", "short"], true);
        assert!(cleaned.contains("[REDACTED_PRIVATE_KEY]"));
        assert!(!cleaned.contains("BEGIN RSA PRIVATE KEY"));
        assert!(!cleaned.contains("sk-ant-api03"));
        assert!(!cleaned.contains("AIzaSyA1234"));
        assert!(!cleaned.contains("ghp_12345678"));
        assert!(!cleaned.contains("github_pat_12345678"));
        assert!(!cleaned.contains("xoxb-12345678"));
        assert!(cleaned.contains("[REDACTED_HUB_TOKEN]"));
        assert!(!cleaned.contains("supersecrettoken123"));
        assert!(!cleaned.contains("C:\\Users\\alice"));
        assert!(!cleaned.contains("/Users/alice"));
        assert!(!cleaned.contains("/home/alice"));

        let unmasked = sanitize_share_text("nix /home/alice/proj", &[], false);
        assert!(unmasked.contains("/home/alice/proj"));
    }

    #[test]
    fn sanitize_payload_filters_and_shapes_json() {
        let mut msgs = Vec::new();
        for i in 0..210 {
            msgs.push(json!({ "role": "user", "text": format!("msg-{i}"), "ts": 1_700_000_000_000i64 + i }));
        }
        msgs.push(json!({ "role": "tool", "text": "ignored" }));
        msgs.push(json!({ "role": "assistant", "text": "   " }));
        let payload = sanitize_payload(
            &json!({
                "title": "세션 테스트",
                "agent": "codex",
                "messages": msgs,
                "diffStat": "1 file changed",
                "diff": "+hello",
            }),
            &[],
            false,
        );
        assert_eq!(payload["version"], 1);
        assert_eq!(payload["sanitized"], true);
        assert_eq!(payload["messageCount"], 200);
        assert_eq!(payload["messages"].as_array().unwrap().len(), 200);
        assert_eq!(payload["messages"][0]["text"], "msg-10");
        assert_eq!(payload["messages"][199]["text"], "msg-209");
        assert_eq!(payload["diffStat"], "1 file changed");
        assert_eq!(payload["diff"], "+hello");
    }

    #[test]
    fn render_html_escapes_and_renders_markdown() {
        let payload = json!({
            "version": 1,
            "title": "<script>alert(1)</script>",
            "agent": "claude",
            "messageCount": 1,
            "updatedAt": 1_700_000_000_000i64,
            "messages": [{
                "role": "assistant",
                "text": "hello **bold** `code` [doc](https://example.com/a)\n```rs\nfn main() { println!(\"<hi>\"); }\n```"
            }],
            "diffStat": "a.rs | 1 +",
            "diff": "+<tag>",
        });
        let html = render_share_html(&payload);
        assert!(!html.contains("<script>alert(1)</script>"));
        assert!(html.contains("&lt;script&gt;alert(1)&lt;/script&gt;"));
        assert!(html.contains("<strong>bold</strong>"));
        assert!(html.contains("<code>code</code>"));
        assert!(html.contains(r#"<a href="https://example.com/a" target="_blank" rel="noopener noreferrer">doc</a>"#));
        assert!(html.contains(r#"<pre class="code"><code>fn main() { println!(&quot;&lt;hi&gt;&quot;); }</code></pre>"#));
        assert!(html.contains(r#"<span class="badge">CLAUDE</span>"#));
        assert!(html.contains("시크릿 자동 마스킹 적용됨"));
        assert!(html.contains(r#"<details class="diff-sec">"#));
        assert!(html.contains("오프라인 스냅샷"));

        let md = render_share_markdown(&payload);
        assert!(md.starts_with("# <script>alert(1)</script>\n"));
        assert!(md.contains("에이전트: CLAUDE · 메시지 1개"));
        assert!(md.contains("### CLAUDE\n"));
        assert!(md.contains("## Git 변경 내역"));
        assert!(md.contains("```diff\n+<tag>\n```"));
    }

    #[test]
    fn extract_gist_id_handles_valid_and_invalid_urls() {
        assert_eq!(
            extract_gist_id("https://gist.github.com/octocat/0123456789abcdef0123456789abcdef"),
            Some("0123456789abcdef0123456789abcdef".to_string())
        );
        assert_eq!(
            extract_gist_id("https://gist.github.com/ABCDEF0123456789abcdef"),
            Some("ABCDEF0123456789abcdef".to_string())
        );
        assert_eq!(extract_gist_id("https://gist.github.com/octocat/short"), None);
        assert_eq!(extract_gist_id("https://example.com/0123456789abcdef01234567"), None);
    }
}

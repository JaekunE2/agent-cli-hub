use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use serde::Serialize;
use std::{
    collections::HashMap,
    fs,
    path::{Component, Path},
    process::{Command, Stdio},
    time::{SystemTime, UNIX_EPOCH},
};

const ALL_SHARED_DIRS: &[&str] = &[
    "sessions",
    "plugins",
    "skills",
    "prompts",
    "memories",
    "computer-use",
    "code-review-plugin",
    "packages",
];
const SHARED_FILES: &[&str] = &["config.toml", "AGENTS.md"];
const USAGE: &str = "usage: ccd codex [ls | add | rm <email|id> | tokens [account] [--week] [--json]]";

#[derive(Debug, Clone, PartialEq, Eq)]
struct AccountInfo {
    id: String,
    label: String,
    auth_path: String,
    home: Option<String>,
    main: bool,
    email: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct RankedAccount {
    id: String,
    label: String,
    auth_path: String,
    home: Option<String>,
    main: bool,
    email: Option<String>,
    five_h: Option<f64>,
    weekly: Option<f64>,
    score: f64,
    usable: bool,
    credit_only: bool,
    limited: bool,
    reset: Option<V>,
    error: Option<String>,
}

fn user_home() -> Option<PathBuf> {
    env::var_os("USERPROFILE")
        .or_else(|| env::var_os("HOME"))
        .map(PathBuf::from)
}

fn main_home() -> Result<PathBuf> {
    user_home()
        .map(|h| h.join(".codex"))
        .ok_or_else(|| "홈 폴더를 찾지 못했습니다.".into())
}

fn accounts_root() -> Result<PathBuf> {
    user_home()
        .map(|h| h.join(".codex-accounts"))
        .ok_or_else(|| "홈 폴더를 찾지 못했습니다.".into())
}

fn normalize_path(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            _ => out.push(part),
        }
    }
    out
}

fn norm_key(path: &Path) -> String {
    let resolved = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
    normalize_path(&resolved)
        .to_string_lossy()
        .replace('\\', "/")
        .trim_end_matches('/')
        .to_lowercase()
}

fn is_main(auth_path: &Path, main_dir: &Path) -> bool {
    let Some(parent) = auth_path.parent() else {
        return false;
    };
    norm_key(parent) == norm_key(main_dir)
}

fn read_json_file(path: &Path) -> Option<V> {
    let bytes = fs::read(path).ok()?;
    let body = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
    serde_json::from_slice(body).ok()
}

fn load_config(root: &Path) -> V {
    crate::llm::store::read(&root.join("config.json"), 2 * 1024 * 1024)
        .ok()
        .flatten()
        .and_then(|data| {
            let body = data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data);
            serde_json::from_slice(body).ok()
        })
        .unwrap_or(V::Null)
}

fn usage_dir(root: &Path, cfg: &V) -> PathBuf {
    let picked = env::var_os("CCD_USAGE_DIR")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            cfg["usageDir"]
                .as_str()
                .filter(|s| !s.trim().is_empty())
                .map(PathBuf::from)
        })
        .unwrap_or_else(|| {
            let sibling = root.with_file_name("ai-usage");
            if !sibling.exists() {
                if let Some(home) = user_home() {
                    return home.join("ai-usage-dashboard");
                }
            }
            sibling
        });
    normalize_path(&root.join(picked))
}

fn decode_jwt_email(auth_path: &Path) -> Option<String> {
    let auth = read_json_file(auth_path)?;
    let token = auth["tokens"]["id_token"].as_str()?;
    let payload_b64 = token.split('.').nth(1)?.trim_end_matches('=');
    let raw = URL_SAFE_NO_PAD.decode(payload_b64).ok()?;
    let payload: V = serde_json::from_slice(&raw).ok()?;
    payload["email"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

fn list_accounts(usage_dir: &Path, main_dir: &Path) -> Vec<AccountInfo> {
    let cfg = read_json_file(&usage_dir.join("accounts.json")).unwrap_or(V::Null);
    let mut out = Vec::new();
    for a in list(&cfg["accounts"]) {
        if a["type"] != "codex" {
            continue;
        }
        let auth_path = text(&a["authPath"]);
        if auth_path.is_empty() {
            continue;
        }
        let path = Path::new(auth_path);
        let main = is_main(path, main_dir);
        let home = if main {
            None
        } else {
            path.parent().map(|p| p.to_string_lossy().into_owned())
        };
        out.push(AccountInfo {
            id: text(&a["id"]).to_owned(),
            label: text(&a["label"]).to_owned(),
            auth_path: auth_path.to_owned(),
            home,
            main,
            email: decode_jwt_email(path),
        });
    }
    let main_auth = main_dir.join("auth.json");
    if !out.iter().any(|a| a.main) && main_auth.exists() {
        let email = decode_jwt_email(&main_auth);
        out.insert(
            0,
            AccountInfo {
                id: "auto-codex".into(),
                label: "ChatGPT / Codex (이 PC)".into(),
                auth_path: main_auth.to_string_lossy().into_owned(),
                home: None,
                main: true,
                email,
            },
        );
    }
    out
}

fn meter<'a>(u: &'a V, needle: &str) -> Option<&'a V> {
    list(&u["meters"])
        .iter()
        .find(|m| text(&m["name"]).contains(needle))
}

fn credit_balance_positive(note: &str) -> bool {
    if note == "크레딧 무제한" {
        return true;
    }
    let Some(rest) = note.strip_prefix("남은 크레딧:") else {
        return false;
    };
    let raw = rest.trim_start();
    if raw.is_empty()
        || !raw
            .bytes()
            .all(|b| b.is_ascii_digit() || b == b',' || b == b'.')
    {
        return false;
    }
    raw.replace(',', "")
        .parse::<f64>()
        .is_ok_and(|n| n.is_finite() && n > 0.0)
}

fn rank_accounts(accounts: Vec<AccountInfo>, usage: Option<&V>) -> Vec<RankedAccount> {
    let usage_list = usage.map(|u| list(&u["accounts"])).unwrap_or(&[]);
    let by_id: HashMap<&str, &V> = usage_list
        .iter()
        .filter_map(|a| a["id"].as_str().map(|id| (id, a)))
        .collect();
    let auto_main = usage_list
        .iter()
        .find(|a| a["provider"] == "ChatGPT" && a["id"] == "auto-codex");

    let mut ranked: Vec<RankedAccount> = accounts
        .into_iter()
        .map(|a| {
            let u = by_id
                .get(a.id.as_str())
                .copied()
                .or_else(|| if a.main { auto_main } else { None });
            let five_h = u
                .and_then(|x| meter(x, "5시간"))
                .and_then(|m| m["usedPercent"].as_f64());
            let weekly = u
                .and_then(|x| meter(x, "주간"))
                .and_then(|m| m["usedPercent"].as_f64());
            let limited = u
                .map(|x| {
                    list(&x["notes"])
                        .iter()
                        .any(|n| text(n).contains("한도에 도달"))
                })
                .unwrap_or(false);
            let u_ok = u.and_then(|x| x["ok"].as_bool());
            let known = u_ok == Some(true) && (five_h.is_some() || weekly.is_some());
            let score = if known {
                (100.0 - five_h.unwrap_or(0.0)).min(100.0 - weekly.unwrap_or(0.0))
            } else {
                50.0
            };
            let reset = u
                .and_then(|x| meter(x, "5시간"))
                .and_then(|m| m.get("resetsAt"))
                .filter(|v| !v.is_null() && !text(v).is_empty() || v.is_number())
                .cloned();
            let has_credits = u
                .and_then(|x| x["codexHasCredits"].as_bool())
                .unwrap_or_else(|| {
                    u.map(|x| {
                        list(&x["notes"])
                            .iter()
                            .any(|n| credit_balance_positive(text(n)))
                    })
                    .unwrap_or(false)
                });
            let credit_only = u_ok == Some(true) && (limited || score <= 0.0) && has_credits;
            let usable = u_ok != Some(false) && score > 0.0 && !limited;
            let error = if u_ok == Some(false) {
                u.and_then(|x| x["error"].as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
            } else {
                None
            };
            let email = a.email.or_else(|| {
                u.and_then(|x| x["email"].as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
            });

            RankedAccount {
                id: a.id,
                label: a.label,
                auth_path: a.auth_path,
                home: a.home,
                main: a.main,
                email,
                five_h,
                weekly,
                score,
                usable,
                credit_only,
                limited,
                reset,
                error,
            }
        })
        .collect();

    ranked.sort_by(|x, y| y.usable.cmp(&x.usable).then_with(|| y.score.total_cmp(&x.score)));
    ranked
}

#[cfg(windows)]
fn link_dir(src: &Path, dst: &Path) {
    use std::os::windows::process::CommandExt;
    if !src.is_dir() || dst.symlink_metadata().is_ok() {
        return;
    }
    let (Some(s), Some(d)) = (src.to_str(), dst.to_str()) else {
        return;
    };
    if [s, d]
        .iter()
        .any(|p| p.contains(['%', '"', '\r', '\n', '&', '|', '<', '>', '^', '!']))
    {
        return;
    }
    let _ = Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(dst)
        .arg(src)
        .creation_flags(0x0800_0000)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

#[cfg(unix)]
fn link_dir(src: &Path, dst: &Path) {
    if !src.is_dir() || dst.symlink_metadata().is_ok() {
        return;
    }
    let _ = std::os::unix::fs::symlink(src, dst);
}

#[cfg(not(any(windows, unix)))]
fn link_dir(_src: &Path, _dst: &Path) {}

fn prepare_new_home(home: &Path, main_dir: &Path) {
    let _ = fs::create_dir_all(home);
    for d in ALL_SHARED_DIRS {
        let src = main_dir.join(d);
        let dst = home.join(d);
        if src.is_dir() && dst.symlink_metadata().is_err() {
            link_dir(&src, &dst);
        }
    }
    for f in SHARED_FILES {
        let src = main_dir.join(f);
        let dst = home.join(f);
        if src.is_file() && dst.symlink_metadata().is_err() {
            let _ = fs::copy(&src, &dst);
        }
    }
}

fn codex_exe(cfg: &V, main_dir: &Path) -> String {
    let mut cands = Vec::new();
    if let Some(s) = cfg["codex"].as_str().filter(|s| !s.trim().is_empty()) {
        cands.push(PathBuf::from(s));
    }
    if let Some(s) = env::var_os("CODEX_EXE").filter(|s| !s.is_empty()) {
        cands.push(PathBuf::from(s));
    }
    cands.push(
        main_dir
            .join("plugins")
            .join(".plugin-appserver")
            .join("codex.exe"),
    );
    for p in cands {
        if p.exists() {
            return p.to_string_lossy().into_owned();
        }
    }
    if cfg!(windows) {
        "codex.cmd".into()
    } else {
        "codex".into()
    }
}

fn fmt_pct(v: Option<f64>) -> String {
    match v {
        Some(n) if n.fract() == 0.0 => format!("{}", n as i64),
        Some(n) => format!("{n}"),
        None => "-".into(),
    }
}

fn sanitize_email(email: &str) -> String {
    email
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '@' | '-') {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn filter_by_account(items: &[V], account: &str) -> Vec<V> {
    if account.is_empty() {
        return items.to_vec();
    }
    items
        .iter()
        .filter(|item| text(&item["account"]).eq_ignore_ascii_case(account))
        .cloned()
        .collect()
}

fn format_tokens_report(report: &V, week: bool) -> String {
    let mut lines = Vec::new();
    for period in list(&report["periods"]) {
        lines.push(format!(
            "{} | 한도 주기 {} → {}",
            text(&period["account"]),
            period["startAt"],
            period["resetAt"]
        ));
    }
    let groups = list(&report["groups"]);
    let estimates = list(&report["estimates"]);
    if groups.is_empty() && estimates.is_empty() {
        lines.push("저장된 Codex CLI 토큰 기록이 없습니다.".into());
        return lines.join("\n");
    }
    let scope = if week {
        "최근 한도 초기화 이후"
    } else {
        "저장된 전체"
    };
    lines.push(format!(
        "Codex CLI · 이 PC · {scope} · {}",
        text(&report["collectedAt"])
    ));
    for g in groups {
        let acct = {
            let s = text(&g["account"]);
            if s.is_empty() { "계정 미확인" } else { s }
        };
        let model = {
            let s = text(&g["model"]);
            if s.is_empty() { "?" } else { s }
        };
        let effort = {
            let s = text(&g["effort"]);
            if s.is_empty() { "?" } else { s }
        };
        lines.push(format!(
            "{acct} | {model} / {effort} | 합계 {} | 캐시 입력 {} | 비캐시 입력 {} | 출력 {} (추론 {})",
            g["total_tokens"].as_u64().unwrap_or(0),
            g["cached_input_tokens"].as_u64().unwrap_or(0),
            g["uncached_input_tokens"].as_u64().unwrap_or(0),
            g["output_tokens"].as_u64().unwrap_or(0),
            g["reasoning_output_tokens"].as_u64().unwrap_or(0),
        ));
    }
    for o in list(&report["observations"]) {
        lines.push(format!(
            "{} | 계정 사용률 변화 · 관측 | {}% → {}% (+{:.1}%p)",
            text(&o["account"]),
            o["from"].as_f64().unwrap_or(0.0),
            o["to"].as_f64().unwrap_or(0.0),
            o["changePoints"].as_f64().unwrap_or(0.0)
        ));
    }
    for e in estimates {
        let Some(cost) = e["costUsd"].as_f64() else {
            continue;
        };
        let acct = text(&e["account"]);
        lines.push(format!("{acct} | API 환산액 추정 ${cost:.2}"));
        if e["scope"] == "hub-collected-cli" {
            if let Some(percent) = e["percent"].as_f64() {
                let observed = e["observedLocalPercent"].as_f64();
                let value = observed.unwrap_or(percent);
                let capped = if observed.is_some() {
                    e["observedCappedByAccount"].as_bool().unwrap_or(false)
                } else {
                    e["cappedByAccount"].as_bool().unwrap_or(false)
                };
                let basis = e["basisUsd"].as_f64().unwrap_or(0.0);
                let prefix = if capped { "≤" } else { "" };
                let suffix = if capped { " (추정 상한)" } else { "" };
                lines.push(format!(
                    "Hub 수집분 사용률 추정 {prefix}{value:.1}%{suffix} · 주간 기준액 ${basis:.2}"
                ));
            }
        }
    }
    lines.join("\n")
}

async fn run_ls(c: &Client, a: &Args, udir: &Path, main_dir: &Path) -> Result<()> {
    let accounts = list_accounts(udir, main_dir);
    let usage = c.get("/api/usage").await.ok();
    let ranked = rank_accounts(accounts, usage.as_ref());
    if a.has("json") {
        let v = serde_json::to_value(&ranked).map_err(|_| "JSON 직렬화에 실패했습니다.")?;
        println!("{v}");
        return Ok(());
    }
    println!("Codex (ChatGPT) accounts — best first (5h% / weekly% used)");
    for acc in &ranked {
        let mark = if acc.usable {
            "✓"
        } else if acc.limited {
            "✗ limit"
        } else {
            "?"
        };
        let name = acc.email.as_deref().unwrap_or(acc.label.as_str());
        let loc = if acc.main {
            "  (이 PC 기본 로그인 ~/.codex)".to_owned()
        } else {
            format!("  {}", acc.home.as_deref().unwrap_or(""))
        };
        let err = acc
            .error
            .as_deref()
            .map(|e| format!("  ! {e}"))
            .unwrap_or_default();
        println!(
            "  {mark:<8}{name:<34} 5h {}  wk {}{loc}{err}",
            fmt_pct(acc.five_h),
            fmt_pct(acc.weekly)
        );
    }
    println!("\nadd another: ccd codex add   (device code: log in on any browser/phone with the other account)");
    Ok(())
}

async fn run_add(c: &Client, udir: &Path, main_dir: &Path, exe: &str) -> Result<()> {
    println!("새 ChatGPT 계정으로 Codex 로그인 — 아래에 나오는 주소를 아무 브라우저(폰 가능)에서 열고 코드를 넣은 뒤, 추가할 계정으로 로그인하세요.\n");
    let root = accounts_root()?;
    fs::create_dir_all(&root).map_err(|_| "계정 폴더를 만들지 못했습니다.")?;
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "시각 확인 실패")?
        .as_millis();
    let tmp = root.join(format!("_new-{ms}"));
    prepare_new_home(&tmp, main_dir);
    let _ = fs::remove_file(tmp.join("auth.json"));
    let status = Command::new(exe)
        .args(["login", "--device-auth"])
        .env("CODEX_HOME", &tmp)
        .stdin(Stdio::inherit())
        .stdout(Stdio::inherit())
        .stderr(Stdio::inherit())
        .status();
    if !status.is_ok_and(|s| s.success()) {
        let _ = fs::remove_dir_all(&tmp);
        return Err("로그인 실패: 로그인이 끝나지 않았습니다 (취소·시간 초과)".into());
    }
    let tmp_auth = tmp.join("auth.json");
    let Some(email) = decode_jwt_email(&tmp_auth) else {
        let _ = fs::remove_dir_all(&tmp);
        return Err("로그인 실패: 로그인 정보(auth.json)를 찾지 못했습니다".into());
    };
    let home = root.join(sanitize_email(&email));
    if home.exists() {
        fs::copy(&tmp_auth, home.join("auth.json"))
            .map_err(|_| "로그인 정보를 저장하지 못했습니다.")?;
        let _ = fs::remove_dir_all(&tmp);
    } else if fs::rename(&tmp, &home).is_err() {
        fs::create_dir_all(&home).map_err(|_| "계정 폴더를 만들지 못했습니다.")?;
        fs::copy(&tmp_auth, home.join("auth.json"))
            .map_err(|_| "로그인 정보를 저장하지 못했습니다.")?;
        let _ = fs::remove_dir_all(&tmp);
    }
    prepare_new_home(&home, main_dir);
    let auth_path = home.join("auth.json").to_string_lossy().into_owned();
    let existing = list_accounts(udir, main_dir);
    let dup_email = existing.iter().any(|x| {
        x.email
            .as_deref()
            .is_some_and(|e| e.eq_ignore_ascii_case(&email))
            && !x.auth_path.eq_ignore_ascii_case(&auth_path)
    });
    let same_path = existing
        .iter()
        .any(|x| x.auth_path.eq_ignore_ascii_case(&auth_path));
    if dup_email {
        println!(
            "\n{email}는 이미 등록된 계정과 같습니다 (같은 한도를 씀). 로그인 정보만 {}에 저장했습니다.",
            home.display()
        );
    } else if !same_path {
        c.post(
            "/api/usage/accounts",
            json!({
                "account": {
                    "type": "codex",
                    "label": email,
                    "authPath": auth_path,
                    "refresh": true
                }
            }),
        )
        .await
        .map_err(|e| format!("로그인은 됐지만 사용량 대시보드 등록 실패: {e}"))?;
    }
    println!(
        "\n✓ {email} 추가됨 ({}). codex 터미널의 '다른 계정' 버튼이나 ccd switch, ccd gpt --account로 쓸 수 있습니다.",
        home.display()
    );
    Ok(())
}

async fn run_rm(c: &Client, a: &Args, udir: &Path, main_dir: &Path) -> Result<()> {
    let target = a.pos(2).to_lowercase();
    if target.is_empty() {
        return Err("usage: ccd codex rm <email|id>   (ccd codex ls)".into());
    }
    let acc = list_accounts(udir, main_dir)
        .into_iter()
        .find(|x| {
            x.id.to_lowercase() == target
                || x.label.to_lowercase() == target
                || x.email.as_deref().is_some_and(|e| e.to_lowercase() == target)
        })
        .ok_or_else(|| "usage: ccd codex rm <email|id>   (ccd codex ls)".to_owned())?;
    if acc.main {
        return Err("이 PC 기본 로그인(~/.codex)은 여기서 지우지 않습니다".into());
    }
    c.post(
        "/api/usage/accounts",
        json!({ "action": "delete", "id": acc.id }),
    )
    .await?;
    let name = acc.email.as_deref().unwrap_or(acc.label.as_str());
    println!(
        "removed {name} from the list (login folder kept: {})",
        acc.home.as_deref().unwrap_or("")
    );
    Ok(())
}

async fn run_tokens(c: &Client, a: &Args, hub_root: &Path) -> Result<()> {
    let week = a.has("week");
    let account = if a.has("account") {
        a.get("account")
    } else {
        a.pos(2)
    };
    if week {
        let _ = c.get("/api/usage").await.ok();
    }
    let data_dir = hub_root.join("data");
    let raw = ["codex-tokens.json", "codex-token-ledger.json", "codex-cli-tokens.json"]
        .into_iter()
        .map(|name| data_dir.join(name))
        .find_map(|p| read_json_file(&p));
    let report = match raw {
        Some(v) => json!({
            "groups": filter_by_account(list(&v["groups"]), account),
            "observations": filter_by_account(list(&v["observations"]), account),
            "estimates": filter_by_account(list(&v["estimates"]), account),
            "periods": filter_by_account(list(&v["periods"]), account),
            "collectedAt": v["collectedAt"],
        }),
        None => json!({
            "groups": [],
            "observations": [],
            "estimates": [],
            "periods": []
        }),
    };
    if a.has("json") {
        println!("{report}");
    } else {
        println!("{}", format_tokens_report(&report, week));
    }
    Ok(())
}

pub(crate) async fn run(c: &Client, a: &Args) -> Result<()> {
    let hub_root = crate::llm::store::root()?;
    let cfg = load_config(&hub_root);
    let main_dir = main_home()?;
    let udir = usage_dir(&hub_root, &cfg);
    match a.pos(1) {
        "" | "ls" => run_ls(c, a, &udir, &main_dir).await,
        "add" => {
            let exe = codex_exe(&cfg["gpt"], &main_dir);
            run_add(c, &udir, &main_dir, &exe).await
        }
        "rm" => run_rm(c, a, &udir, &main_dir).await,
        "tokens" => run_tokens(c, a, &hub_root).await,
        _ => Err(USAGE.into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fake_jwt(email: &str) -> String {
        let header = URL_SAFE_NO_PAD.encode(br#"{"alg":"none"}"#);
        let payload = URL_SAFE_NO_PAD.encode(json!({ "email": email }).to_string().as_bytes());
        format!("{header}.{payload}.sig")
    }

    #[test]
    fn decode_jwt_email_cases() {
        let tmp = tempfile::tempdir().unwrap();
        let valid = tmp.path().join("valid.json");
        fs::write(
            &valid,
            json!({ "tokens": { "id_token": fake_jwt("user@example.com") } }).to_string(),
        )
        .unwrap();
        assert_eq!(decode_jwt_email(&valid).as_deref(), Some("user@example.com"));

        let bad = tmp.path().join("bad.json");
        fs::write(&bad, json!({ "tokens": { "id_token": "not-a-jwt" } }).to_string()).unwrap();
        assert_eq!(decode_jwt_email(&bad), None);

        let bad_b64 = tmp.path().join("bad_b64.json");
        fs::write(&bad_b64, json!({ "tokens": { "id_token": "a.!!!.c" } }).to_string()).unwrap();
        assert_eq!(decode_jwt_email(&bad_b64), None);

        assert_eq!(decode_jwt_email(&tmp.path().join("missing.json")), None);
    }

    #[test]
    fn list_accounts_auto_fallback_and_main_dedup() {
        let tmp = tempfile::tempdir().unwrap();
        let udir = tmp.path().join("usage");
        let main_dir = tmp.path().join(".codex");
        let extra_dir = tmp.path().join(".codex-accounts").join("second");
        fs::create_dir_all(&udir).unwrap();
        fs::create_dir_all(&main_dir).unwrap();
        fs::create_dir_all(&extra_dir).unwrap();

        let main_auth = main_dir.join("auth.json");
        let extra_auth = extra_dir.join("auth.json");
        fs::write(
            &main_auth,
            json!({ "tokens": { "id_token": fake_jwt("main@example.com") } }).to_string(),
        )
        .unwrap();
        fs::write(
            &extra_auth,
            json!({ "tokens": { "id_token": fake_jwt("second@example.com") } }).to_string(),
        )
        .unwrap();

        // Fallback adds auto-codex when no registered main account exists.
        fs::write(
            udir.join("accounts.json"),
            json!({
                "accounts": [
                    { "id": "sec", "type": "codex", "label": "Second", "authPath": extra_auth },
                    { "id": "cl", "type": "claude", "label": "Claude", "authPath": extra_auth }
                ]
            })
            .to_string(),
        )
        .unwrap();
        let list1 = list_accounts(&udir, &main_dir);
        assert_eq!(list1.len(), 2);
        assert_eq!(list1[0].id, "auto-codex");
        assert!(list1[0].main);
        assert_eq!(list1[0].home, None);
        assert_eq!(list1[0].email.as_deref(), Some("main@example.com"));
        assert_eq!(list1[1].id, "sec");
        assert!(!list1[1].main);
        assert_eq!(list1[1].email.as_deref(), Some("second@example.com"));

        // Explicit main entry prevents auto-codex duplication.
        fs::write(
            udir.join("accounts.json"),
            json!({
                "accounts": [
                    { "id": "main-reg", "type": "codex", "label": "Main", "authPath": main_auth },
                    { "id": "sec", "type": "codex", "label": "Second", "authPath": extra_auth }
                ]
            })
            .to_string(),
        )
        .unwrap();
        let list2 = list_accounts(&udir, &main_dir);
        assert_eq!(list2.len(), 2);
        assert!(!list2.iter().any(|a| a.id == "auto-codex"));
        assert_eq!(list2[0].id, "main-reg");
        assert!(list2[0].main);
    }

    #[test]
    fn rank_accounts_ordering_limits_and_credits() {
        let acc = |id: &str, main: bool| AccountInfo {
            id: id.into(),
            label: id.into(),
            auth_path: format!("/fake/{id}/auth.json"),
            home: if main { None } else { Some(format!("/fake/{id}")) },
            main,
            email: None,
        };
        let usage = json!({
            "accounts": [
                {
                    "id": "low",
                    "ok": true,
                    "email": "low@example.com",
                    "meters": [
                        { "name": "5시간", "usedPercent": 80, "resetsAt": "2026-01-01T00:00:00Z" },
                        { "name": "주간", "usedPercent": 20 }
                    ]
                },
                {
                    "id": "best",
                    "ok": true,
                    "meters": [
                        { "name": "5시간", "usedPercent": 10 },
                        { "name": "주간", "usedPercent": 25 }
                    ]
                },
                {
                    "id": "limited-unlimited",
                    "ok": true,
                    "meters": [{ "name": "5시간", "usedPercent": 100 }],
                    "notes": ["한도에 도달", "크레딧 무제한"]
                },
                {
                    "id": "credit-bal",
                    "ok": true,
                    "meters": [{ "name": "주간", "usedPercent": 100 }],
                    "notes": ["남은 크레딧: 12.5"]
                }
            ]
        });

        let ranked = rank_accounts(
            vec![
                acc("low", false),
                acc("limited-unlimited", false),
                acc("best", true),
                acc("credit-bal", false),
            ],
            Some(&usage),
        );

        assert_eq!(ranked[0].id, "best");
        assert!(ranked[0].usable);
        assert_eq!(ranked[0].score, 75.0);

        assert_eq!(ranked[1].id, "low");
        assert!(ranked[1].usable);
        assert_eq!(ranked[1].score, 20.0);
        assert_eq!(ranked[1].email.as_deref(), Some("low@example.com"));
        assert_eq!(
            ranked[1].reset.as_ref().and_then(V::as_str),
            Some("2026-01-01T00:00:00Z")
        );

        let lim = ranked.iter().find(|a| a.id == "limited-unlimited").unwrap();
        assert!(!lim.usable);
        assert!(lim.limited);
        assert!(lim.credit_only);

        let bal = ranked.iter().find(|a| a.id == "credit-bal").unwrap();
        assert!(!bal.usable);
        assert!(!bal.limited);
        assert_eq!(bal.score, 0.0);
        assert!(bal.credit_only);

        let serialized = serde_json::to_value(&ranked[1]).unwrap();
        assert!(serialized.get("authPath").is_some());
        assert!(serialized.get("fiveH").is_some());
        assert!(serialized.get("creditOnly").is_some());
    }

    #[test]
    fn prepare_new_home_links_dirs_and_copies_files() {
        let tmp = tempfile::tempdir().unwrap();
        let main_dir = tmp.path().join(".codex");
        let home = tmp.path().join(".codex-accounts").join("new");
        fs::create_dir_all(main_dir.join("sessions")).unwrap();
        fs::create_dir_all(main_dir.join("plugins")).unwrap();
        fs::write(main_dir.join("sessions").join("s1.jsonl"), "{}").unwrap();
        fs::write(main_dir.join("config.toml"), "model = \"x\"\n").unwrap();
        fs::write(main_dir.join("AGENTS.md"), "rules").unwrap();

        // Pre-existing real folder must be left untouched.
        fs::create_dir_all(home.join("skills")).unwrap();
        fs::create_dir_all(main_dir.join("skills")).unwrap();
        fs::write(home.join("skills").join("keep.txt"), "local").unwrap();

        prepare_new_home(&home, &main_dir);
        assert_eq!(
            fs::read_to_string(home.join("config.toml")).unwrap(),
            "model = \"x\"\n"
        );
        assert_eq!(fs::read_to_string(home.join("AGENTS.md")).unwrap(), "rules");
        assert!(fs::read_link(home.join("skills")).is_err());
        assert_eq!(
            fs::read_to_string(home.join("skills").join("keep.txt")).unwrap(),
            "local"
        );
        #[cfg(any(windows, unix))]
        {
            assert!(fs::read_link(home.join("sessions")).is_ok());
            assert!(fs::read_link(home.join("plugins")).is_ok());
            assert_eq!(
                fs::read_to_string(home.join("sessions").join("s1.jsonl")).unwrap(),
                "{}"
            );
        }
    }

    #[test]
    fn codex_exe_precedence() {
        let tmp = tempfile::tempdir().unwrap();
        let main_dir = tmp.path().join(".codex");
        let bundled = main_dir
            .join("plugins")
            .join(".plugin-appserver")
            .join("codex.exe");
        let configured = tmp.path().join("custom-codex.exe");
        fs::create_dir_all(bundled.parent().unwrap()).unwrap();
        fs::write(&bundled, b"").unwrap();
        fs::write(&configured, b"").unwrap();

        let cfg = json!({ "codex": configured });
        assert_eq!(
            codex_exe(&cfg, &main_dir),
            configured.to_string_lossy().as_ref()
        );

        let missing_cfg = json!({ "codex": tmp.path().join("nope.exe") });
        let env_val = env::var_os("CODEX_EXE");
        if env_val.is_none_or(|v| !PathBuf::from(v).exists()) {
            assert_eq!(
                codex_exe(&missing_cfg, &main_dir),
                bundled.to_string_lossy().as_ref()
            );
            let empty_main = tmp.path().join("empty");
            assert_eq!(
                codex_exe(&V::Null, &empty_main),
                if cfg!(windows) { "codex.cmd" } else { "codex" }
            );
        }
    }
}

use super::*;
use axum::{
    Router,
    body::Body,
    extract::Query,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use std::{collections::HashMap, io::Write};
#[cfg(windows)]
use std::process::{Command, Stdio};

pub(super) const PHASES: &[&str] = &[
    "P0_idea",
    "P1_literature",
    "P2_plan",
    "P3_implement",
    "P4_experiment",
    "P5_analyze",
    "P6_write",
    "P7_polish",
    "P8_repro",
    "P9_review",
    "P10_submission",
];

const OUT_SKIP: &[&str] = &[
    ".git",
    ".claude",
    "node_modules",
    "__pycache__",
    "checkpoints",
    "data",
    "wandb",
    ".venv",
];

const OUT_EXT: &[&str] = &[
    "md", "tex", "bib", "json", "py", "yaml", "yml", "csv", "txt", "png", "jpg", "jpeg", "gif",
    "webp", "svg", "pdf", "sh", "ps1", "mp4", "webm", "mov", "html", "htm", "ply", "glb", "obj",
    "docx", "xlsx", "pptx",
];

const ERR_LOCAL: &str = "허브 PC에서만 변경할 수 있습니다.";
const MAX_TEXT_FILE_BYTES: u64 = 800_000;
const SUBMIT_MSG: &str = "[투고 준비 — 사용자 선택] 목표가 P10_submission으로 바뀌었습니다. research/submission/에 투고 패키지를 준비하세요: \
학회·저널 형식 재확인(템플릿·쪽수·이중맹검 익명화·참고문헌 형식), 컴파일된 PDF, 보충자료, 코드·데이터 공개 문구, 커버레터, (저널이 요구하면) highlights·graphical abstract, \
저자·사사 정보는 사용자가 채울 자리표시로(이름·ORCID·과제번호 추측 금지), SUBMIT_CHECKLIST.md(요구사항→파일→✓). \
제출·업로드·가입·메일 발송은 절대 하지 말 것 — 제출은 사용자가 합니다. 체크리스트가 모두 ✓이고 PDF가 컴파일되면 done.";

fn json_err(status: StatusCode, msg: impl Into<String>) -> Reply {
    (status, Json(json!({ "ok": false, "error": msg.into() })))
}

fn forbidden() -> Reply {
    json_err(StatusCode::FORBIDDEN, ERR_LOCAL)
}

fn status_reply(code: StatusCode) -> Reply {
    match code {
        StatusCode::NOT_FOUND => json_err(code, "no such project"),
        StatusCode::FORBIDDEN => json_err(code, "허용되지 않은 경로입니다"),
        StatusCode::BAD_REQUEST => json_err(code, "bad request"),
        StatusCode::CONFLICT => json_err(code, "변경 사항을 새로고침한 후 다시 시도하세요."),
        _ => error(code),
    }
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn now_inbox_stamp() -> String {
    if let Some(dt) = crate::local_time::now() {
        dt.format("%Y. %m. %d. %H:%M:%S").to_string()
    } else {
        now_iso()
    }
}

fn is_skip_seg(name: &str) -> bool {
    OUT_SKIP.iter().any(|s| s.eq_ignore_ascii_case(name))
}

fn ext_lower(path: &Path) -> String {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default()
}

fn has_out_ext(path: &Path) -> bool {
    let ext = ext_lower(path);
    OUT_EXT.iter().any(|e| *e == ext)
}

fn kind_of(ext: &str) -> &'static str {
    match ext {
        "mp4" | "webm" | "mov" | "mkv" | "avi" | "m4v" => "video",
        "mp3" | "wav" | "m4a" => "audio",
        "pdf" => "pdf",
        "png" | "apng" | "jpg" | "jpeg" | "gif" | "webp" | "avif" | "bmp" | "ico" | "svg" => {
            "image"
        }
        "html" | "htm" => "html",
        "md" => "markdown",
        "txt" | "log" | "csv" | "tsv" | "json" | "jsonl" | "yaml" | "yml" | "tex" | "bib" | "py" => {
            "text"
        }
        _ => "file",
    }
}

fn is_rich(item: &V) -> bool {
    let kind = text(&item["kind"]);
    let ext = text(&item["ext"]);
    !matches!(kind, "text" | "file")
        || matches!(ext, "docx" | "xlsx" | "pptx" | "ply" | "glb" | "obj")
}

fn mime_for(path: &Path) -> &'static str {
    match ext_lower(path).as_str() {
        "mp4" | "m4v" => "video/mp4",
        "webm" => "video/webm",
        "mov" => "video/quicktime",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "pdf" => "application/pdf",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "html" | "htm" => "text/html; charset=utf-8",
        "md" | "txt" | "csv" | "yaml" | "yml" | "tex" | "bib" | "py" | "sh" | "ps1" => {
            "text/plain; charset=utf-8"
        }
        "json" => "application/json; charset=utf-8",
        "docx" => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xlsx" => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        _ => "application/octet-stream",
    }
}

fn mtime_ms(meta: &fs::Metadata) -> f64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}

fn valid_slug(slug: &str) -> bool {
    !slug.is_empty()
        && slug != "."
        && slug != ".."
        && !slug.contains(['/', '\\', ':', '\0'])
        && !slug.chars().any(char::is_control)
}

fn by_slug(slug: &str) -> Result<(PathBuf, V)> {
    if !valid_slug(slug) {
        return Err(BAD);
    }
    let root = registry()?;
    if !crate::library::files::directory(&root).map_err(|_| IO)? {
        return Err(StatusCode::NOT_FOUND);
    }
    for entry in fs::read_dir(&root).map_err(|_| IO)?.flatten() {
        let dir = entry.path();
        if !plain(&dir).is_some_and(|m| m.is_dir()) {
            continue;
        }
        let state_path = dir.join("research").join("state.json");
        let Ok(file) = sessions::disk::File::open(state_path) else {
            continue;
        };
        let Ok(Some(state)) = file.read() else {
            continue;
        };
        if !state.is_object() {
            continue;
        }
        let base = dir.file_name().and_then(|s| s.to_str()).unwrap_or_default();
        let state_slug = state["slug"].as_str().unwrap_or(base);
        if state_slug == slug || base == slug {
            return Ok((dir, state));
        }
    }
    Err(StatusCode::NOT_FOUND)
}

fn walk_outputs(root: &Path, cur: &Path, depth: usize, out: &mut Vec<V>, errors: &mut usize) {
    let Ok(entries) = fs::read_dir(cur) else {
        *errors += 1;
        return;
    };
    for entry in entries.flatten() {
        let name_os = entry.file_name();
        let Some(name) = name_os.to_str() else {
            continue;
        };
        if is_skip_seg(name) {
            continue;
        }
        let path = entry.path();
        let meta = match path.symlink_metadata() {
            Ok(m) => m,
            Err(_) => {
                *errors += 1;
                continue;
            }
        };
        if meta.is_symlink() {
            continue;
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if meta.file_attributes() & 0x400 != 0 {
                continue;
            }
        }
        if meta.is_dir() {
            if depth < 4 {
                walk_outputs(root, &path, depth + 1, out, errors);
            }
            continue;
        }
        if !meta.is_file() {
            continue;
        }
        let lower_name = name.to_ascii_lowercase();
        if lower_name.ends_with("state.json")
            || lower_name.ends_with(".harness.log")
            || !has_out_ext(&path)
        {
            continue;
        }
        let Ok(rel) = path.strip_prefix(root) else {
            *errors += 1;
            continue;
        };
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        let ext = ext_lower(&path);
        let kind = kind_of(&ext);
        out.push(json!({
            "path": rel_str,
            "name": name,
            "ext": ext,
            "kind": kind,
            "size": meta.len(),
            "mtime": mtime_ms(&meta),
        }));
    }
}

fn list_outputs(dir: &Path) -> (Vec<V>, usize) {
    let mut out = Vec::new();
    let mut errors = 0usize;
    walk_outputs(dir, dir, 0, &mut out, &mut errors);
    out.sort_by(|a, b| {
        b["mtime"]
            .as_f64()
            .unwrap_or(0.0)
            .total_cmp(&a["mtime"].as_f64().unwrap_or(0.0))
    });
    let mut rich = Vec::new();
    let mut other = Vec::new();
    for item in out {
        if is_rich(&item) {
            if rich.len() < 300 {
                rich.push(item);
            }
        } else if other.len() < 300 {
            other.push(item);
        }
    }
    rich.extend(other);
    rich.sort_by(|a, b| {
        b["mtime"]
            .as_f64()
            .unwrap_or(0.0)
            .total_cmp(&a["mtime"].as_f64().unwrap_or(0.0))
    });
    (rich, errors)
}

fn head_file(path: &Path, n: usize) -> String {
    let Some(meta) = plain(path) else {
        return String::new();
    };
    if !meta.is_file() {
        return String::new();
    }
    let Ok(bytes) = fs::read(path) else {
        return String::new();
    };
    let content = String::from_utf8_lossy(&bytes);
    content.lines().take(n).collect::<Vec<_>>().join("\n")
}

fn tail_file(path: &Path, n: usize) -> String {
    let Some(meta) = plain(path) else {
        return String::new();
    };
    if !meta.is_file() {
        return String::new();
    }
    let Ok(bytes) = fs::read(path) else {
        return String::new();
    };
    let content = String::from_utf8_lossy(&bytes);
    let trimmed = content.trim_end();
    let lines: Vec<&str> = trimmed.lines().collect();
    let start = lines.len().saturating_sub(n);
    lines[start..].join("\n")
}

fn ensure_config_obj(state: &mut V) {
    if !state["config"].is_object() {
        state["config"] = json!({});
    }
}

fn update_state(dir: &Path, mut f: impl FnMut(&mut V)) -> Result<V> {
    let path = dir.join("research").join("state.json");
    for attempt in 0..3 {
        let file = sessions::disk::File::open(path.clone()).map_err(|_| IO)?;
        let mut state = file
            .read()
            .map_err(|e| e.0)?
            .ok_or(StatusCode::NOT_FOUND)?;
        if !state.is_object() {
            return Err(IO);
        }
        f(&mut state);
        state["updated_at"] = json!(now_iso());
        match file.save(&state) {
            Ok(()) => return Ok(state),
            Err((StatusCode::CONFLICT, _)) if attempt < 2 => continue,
            Err((code, _)) => return Err(code),
        }
    }
    Err(CONFLICT)
}

fn append_inbox(dir: &Path, body_text: &str, author: &str) -> Result<()> {
    let research_dir = dir.join("research");
    fs::create_dir_all(&research_dir).map_err(|_| IO)?;
    let inbox = research_dir.join("INBOX.md");
    if inbox.symlink_metadata().is_ok() && !plain(&inbox).is_some_and(|m| m.is_file()) {
        return Err(IO);
    }
    let stamp = now_inbox_stamp();
    let entry = format!("\n## {stamp} · {author} (unread)\n{}\n", body_text.trim());
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&inbox)
        .map_err(|_| IO)?;
    file.write_all(entry.as_bytes()).map_err(|_| IO)?;
    Ok(())
}

fn safe_project_file(dir: &Path, rel: &str) -> Result<PathBuf> {
    if rel.is_empty()
        || rel.chars().any(char::is_control)
        || rel.starts_with(['/', '\\'])
        || rel.contains(':')
    {
        return Err(BAD);
    }
    if Path::new(rel).is_absolute() {
        return Err(BAD);
    }
    let mut joined = dir.to_path_buf();
    let mut has_part = false;
    for seg in rel.split(['/', '\\']) {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".."
            || seg.eq_ignore_ascii_case(".git")
            || seg.eq_ignore_ascii_case(".claude")
            || seg.contains(':')
        {
            return Err(BAD);
        }
        joined.push(seg);
        has_part = true;
    }
    if !has_part {
        return Err(BAD);
    }
    let canon_dir = fs::canonicalize(dir).map_err(|_| StatusCode::NOT_FOUND)?;
    let canon_target = fs::canonicalize(&joined).map_err(|e| {
        if e.kind() == std::io::ErrorKind::NotFound {
            StatusCode::NOT_FOUND
        } else {
            BAD
        }
    })?;
    if canon_target == canon_dir || !canon_target.starts_with(&canon_dir) {
        return Err(StatusCode::FORBIDDEN);
    }
    let rel_canon = canon_target
        .strip_prefix(&canon_dir)
        .map_err(|_| StatusCode::FORBIDDEN)?;
    for comp in rel_canon.components() {
        if let std::path::Component::Normal(s) = comp {
            if let Some(name) = s.to_str() {
                if name.eq_ignore_ascii_case(".git") || name.eq_ignore_ascii_case(".claude") {
                    return Err(StatusCode::FORBIDDEN);
                }
            }
        }
    }
    Ok(canon_target)
}

fn parse_range(header: &str, size: u64) -> Option<(u64, u64)> {
    let (a, b) = header.trim().strip_prefix("bytes=")?.split_once('-')?;
    if size == 0 {
        return None;
    }
    if a.is_empty() {
        let suffix = b.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = size.saturating_sub(suffix);
        return Some((start, size));
    }
    let start = a.parse::<u64>().ok()?;
    let end = if b.is_empty() {
        size
    } else {
        b.parse::<u64>().ok()?.saturating_add(1).min(size)
    };
    (start < end).then_some((start, end))
}

fn slugify(name: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = true;
    for ch in name.trim().chars().flat_map(char::to_lowercase) {
        if ch.is_alphanumeric() {
            out.push(ch);
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let capped: String = out.trim_matches('-').chars().take(48).collect();
    let trimmed = capped.trim_end_matches('-');
    if trimmed.is_empty() {
        format!("project-{}", crate::usage::millis())
    } else {
        trimmed.to_owned()
    }
}

fn apply_goal(dir: &Path, goal: &str) -> Result<()> {
    if !PHASES.contains(&goal) {
        return Err(BAD);
    }
    let goal_owned = goal.to_owned();
    update_state(dir, |state| {
        ensure_config_obj(state);
        state["config"]["goal"] = json!(goal_owned);
    })?;
    append_inbox(
        dir,
        &format!(
            "[설정 변경] 목표 지점이 {goal}로 바뀌었습니다. 이 단계 게이트를 통과하면 done으로 마무리하세요."
        ),
        "대시보드",
    )?;
    Ok(())
}

fn apply_control(dir: &Path, action: &str) -> Result<()> {
    let pause = dir.join("research").join("PAUSE");
    match action {
        "pause" => {
            fs::create_dir_all(dir.join("research")).map_err(|_| IO)?;
            fs::write(&pause, format!("paused from dashboard {}\n", now_iso())).map_err(|_| IO)?;
            update_state(dir, |state| {
                state["status"] = json!("paused");
            })?;
            Ok(())
        }
        "resume" => {
            match fs::remove_file(&pause) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => return Err(IO),
            }
            update_state(dir, |state| {
                state["status"] = json!("running");
                state["blocked_reason"] = V::Null;
                state["wake_at"] = V::Null;
                state["limited"] = json!(false);
                if let Some(ap) = state.get_mut("autopilot").and_then(V::as_object_mut) {
                    ap.insert("noProgress".to_owned(), json!(0));
                }
            })?;
            Ok(())
        }
        _ => Err(BAD),
    }
}

fn resolve_new_root(projects_root: &Path, requested: Option<&str>) -> PathBuf {
    let Some(raw) = requested.map(str::trim).filter(|s| !s.is_empty()) else {
        return projects_root.to_path_buf();
    };
    let Some(parent) = projects_root.parent() else {
        return projects_root.to_path_buf();
    };
    let Some(cand) = crate::research_location::join(parent, Path::new(raw)) else {
        return projects_root.to_path_buf();
    };
    let allowed = if cfg!(windows) {
        let base = parent.to_string_lossy().to_ascii_lowercase();
        let target = cand.to_string_lossy().to_ascii_lowercase();
        let prefix = if base.ends_with(['\\', '/']) {
            base
        } else {
            format!("{base}\\")
        };
        target.starts_with(&prefix)
    } else {
        cand.starts_with(parent) && cand != parent
    };
    if allowed {
        cand
    } else {
        projects_root.to_path_buf()
    }
}

fn create_project_in(
    projects_root: &Path,
    body: &V,
) -> std::result::Result<V, (StatusCode, String)> {
    let name = text(&body["name"]).trim();
    let direction = text(&body["direction"]).trim();
    if name.is_empty() || direction.is_empty() {
        return Err((
            BAD,
            "프로젝트 이름과 연구 방향이 필요합니다".to_owned(),
        ));
    }
    let venue = text(&body["venue"]).trim();
    let requested_goal = text(&body["goal"]).trim();
    let goal = if PHASES.contains(&requested_goal) && requested_goal != "P10_submission" {
        requested_goal
    } else {
        "P9_review"
    };
    let kind = match text(&body["kind"]).trim() {
        "derived" => "derived",
        "synthesis" => "synthesis",
        _ => "new",
    };
    let root = resolve_new_root(projects_root, body["root"].as_str());
    let slug = slugify(name);
    let dir = root.join(&slug);
    if dir.exists() {
        return Err((BAD, format!("이미 있는 프로젝트 폴더: {}", dir.display())));
    }
    let r = dir.join("research");
    for sub in [
        "ideas",
        "venue",
        "lit",
        "experiments",
        "analysis",
        "paper",
        "reviews",
        "workers",
    ] {
        fs::create_dir_all(r.join(sub))
            .map_err(|_| (IO, "연구 폴더를 만들 수 없습니다.".to_owned()))?;
    }
    fs::create_dir_all(dir.join("code"))
        .map_err(|_| (IO, "연구 폴더를 만들 수 없습니다.".to_owned()))?;

    let now = now_iso();
    let mut gates = serde_json::Map::new();
    for phase in PHASES {
        gates.insert((*phase).to_owned(), json!({ "passed": false, "evidence": null }));
    }
    let parents: Vec<V> = body["parents"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(V::as_str)
                .map(|s| json!({ "slug": s }))
                .collect()
        })
        .unwrap_or_default();
    let lineage = if kind == "new" {
        V::Null
    } else {
        json!({ "kind": kind, "parents": parents })
    };
    let approval_gates = if body["approvalGates"].is_array() {
        body["approvalGates"].clone()
    } else {
        json!([])
    };
    let state = json!({
        "version": 1,
        "project": name,
        "slug": slug,
        "created_at": now,
        "updated_at": now,
        "status": "running",
        "phase": PHASES[0],
        "iteration": 0,
        "next_action": "BRIEF.md 분석 → 아이디어 후보 도출",
        "director_session_id": null,
        "wake_at": null,
        "wait_reason": "",
        "gates": V::Object(gates),
        "workers": [],
        "config": {
            "goal": goal,
            "venue_hint": if venue.is_empty() { V::Null } else { json!(venue) },
            "approval_gates": approval_gates,
            "overleaf_remote": null
        },
        "result": null,
        "result_summary": null,
        "lineage": lineage,
    });
    let state_file = sessions::disk::File::open(r.join("state.json"))
        .map_err(|e| (e.0, e.1.to_owned()))?;
    state_file
        .save(&state)
        .map_err(|e| (e.0, e.1.to_owned()))?;

    let venue_line = if venue.is_empty() {
        "(지정 없음 — P2에서 조사해 결정)"
    } else {
        venue
    };
    let brief = format!(
        "# 연구 브리프 (사용자 초기 방향)\n\n_작성: {now}_\n\n## 방향\n{direction}\n\n## 목표 학회/저널 (선호)\n{venue_line}\n\n## 이후 사용자 추가 지시\n(INBOX.md에서 처리 후 중요한 것은 여기에 요약)\n"
    );
    fs::write(r.join("BRIEF.md"), brief)
        .map_err(|_| (IO, "BRIEF.md를 작성할 수 없습니다.".to_owned()))?;
    let inbox = "# 사용자 → 디렉터 메시지\n\n대시보드에서 보낸 메시지가 제목 줄 끝에 \"안읽음\" 표시(영문 unread를 괄호로)를 달고 쌓입니다. 처리하면 그 표시를 (read)로 바꾸세요.\n";
    fs::write(r.join("INBOX.md"), inbox)
        .map_err(|_| (IO, "INBOX.md를 작성할 수 없습니다.".to_owned()))?;

    Ok(json!({ "ok": true, "slug": slug, "dir": dir }))
}

fn norm_path(p: &Path) -> String {
    let s = p.to_string_lossy().replace('/', "\\");
    let trimmed = s.trim_end_matches('\\');
    if cfg!(windows) {
        trimmed.to_ascii_lowercase()
    } else {
        trimmed.to_owned()
    }
}

async fn get_detail(
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = params.get("slug").cloned().unwrap_or_default();
    let res = tokio::task::spawn_blocking(move || {
        let (dir, state) = by_slug(&slug)?;
        let r = dir.join("research");
        let (outputs, output_errors) = list_outputs(&dir);
        let mut saved_at = serde_json::Map::new();
        for key in ["PLAN", "REPORT", "FINAL", "DECISIONS", "FAILED"] {
            if let Some(meta) = plain(&r.join(format!("{key}.md"))) {
                saved_at.insert(key.to_owned(), json!(mtime_ms(&meta)));
            }
        }
        let mut out = summary(dir).ok_or(StatusCode::NOT_FOUND)?;
        if let Some(obj) = out.as_object_mut() {
            obj.insert("created_at".to_owned(), state["created_at"].clone());
            obj.insert(
                "config".to_owned(),
                if state["config"].is_object() {
                    state["config"].clone()
                } else {
                    json!({})
                },
            );
            obj.insert("phases".to_owned(), json!(PHASES));
            obj.insert(
                "brief".to_owned(),
                json!(head_file(&r.join("BRIEF.md"), 120)),
            );
            obj.insert(
                "report".to_owned(),
                json!(tail_file(&r.join("REPORT.md"), 300)),
            );
            obj.insert(
                "journal".to_owned(),
                json!(tail_file(&r.join("JOURNAL.md"), 200)),
            );
            obj.insert("plan".to_owned(), json!(head_file(&r.join("PLAN.md"), 400)));
            obj.insert(
                "questions".to_owned(),
                json!(tail_file(&r.join("QUESTIONS.md"), 80)),
            );
            obj.insert(
                "inbox".to_owned(),
                json!(tail_file(&r.join("INBOX.md"), 40)),
            );
            obj.insert(
                "decisions".to_owned(),
                json!(tail_file(&r.join("DECISIONS.md"), 80)),
            );
            obj.insert(
                "failed".to_owned(),
                json!(tail_file(&r.join("FAILED.md"), 60)),
            );
            obj.insert(
                "final".to_owned(),
                json!(head_file(&r.join("FINAL.md"), 200)),
            );
            obj.insert(
                "harnessLog".to_owned(),
                json!(tail_file(&r.join(".harness.log"), 20)),
            );
            obj.insert("outputs".to_owned(), json!(outputs));
            obj.insert("outputErrors".to_owned(), json!(output_errors));
            obj.insert("savedAt".to_owned(), V::Object(saved_at));
        }
        Ok::<V, StatusCode>(out)
    })
    .await
    .unwrap_or(Err(IO));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(c) => status_reply(c),
    }
}

async fn get_file(
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = params.get("slug").cloned().unwrap_or_default();
    let rel = params.get("path").cloned().unwrap_or_default();
    let res = tokio::task::spawn_blocking(move || {
        let (dir, _) = by_slug(&slug).map_err(|c| (c, if c == StatusCode::NOT_FOUND { "no such project" } else { "bad path" }.to_owned()))?;
        let abs = safe_project_file(&dir, &rel).map_err(|c| (c, "bad path".to_owned()))?;
        let Some(meta) = plain(&abs) else {
            return Err((StatusCode::NOT_FOUND, "not found".to_owned()));
        };
        if !meta.is_file() || meta.len() > MAX_TEXT_FILE_BYTES {
            return Err((BAD, "파일이 너무 크거나 파일이 아닙니다".to_owned()));
        }
        let bytes = fs::read(&abs).map_err(|_| (IO, "파일을 읽을 수 없습니다.".to_owned()))?;
        let text_body =
            String::from_utf8(bytes).map_err(|_| (BAD, "텍스트 파일이 아닙니다".to_owned()))?;
        Ok::<V, (StatusCode, String)>(json!({
            "path": rel,
            "size": meta.len(),
            "mtime": mtime_ms(&meta),
            "text": text_body,
        }))
    })
    .await
    .unwrap_or_else(|_| Err((IO, "파일 조회 작업이 중단되었습니다.".to_owned())));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err((code, msg)) => json_err(code, msg),
    }
}

async fn get_raw(
    headers: HeaderMap,
    Query(params): Query<HashMap<String, String>>,
) -> Response {
    if !sessions::local(&headers) {
        return forbidden().into_response();
    }
    let slug = params.get("slug").cloned().unwrap_or_default();
    let rel = params.get("path").cloned().unwrap_or_default();
    let dl = params.get("dl").is_some_and(|v| v == "1");
    let range_hdr = headers
        .get("range")
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);

    let opened = tokio::task::spawn_blocking(move || {
        let (dir, _) = by_slug(&slug).map_err(|c| (c, "no such project".to_owned()))?;
        let abs = safe_project_file(&dir, &rel).map_err(|c| match c {
            StatusCode::NOT_FOUND => (c, "not found".to_owned()),
            _ => (StatusCode::FORBIDDEN, "연구 산출물만 열 수 있습니다".to_owned()),
        })?;
        let canon_dir = fs::canonicalize(&dir)
            .map_err(|_| (StatusCode::NOT_FOUND, "not found".to_owned()))?;
        let rel_canon = abs
            .strip_prefix(&canon_dir)
            .map_err(|_| (StatusCode::FORBIDDEN, "연구 산출물만 열 수 있습니다".to_owned()))?;
        for comp in rel_canon.components() {
            if let std::path::Component::Normal(s) = comp {
                if let Some(name) = s.to_str() {
                    if is_skip_seg(name) {
                        return Err((
                            StatusCode::FORBIDDEN,
                            "연구 산출물만 열 수 있습니다".to_owned(),
                        ));
                    }
                }
            }
        }
        if !has_out_ext(&abs) {
            return Err((
                StatusCode::FORBIDDEN,
                "연구 산출물만 열 수 있습니다".to_owned(),
            ));
        }
        let Some(meta) = plain(&abs) else {
            return Err((StatusCode::NOT_FOUND, "not found".to_owned()));
        };
        if !meta.is_file() {
            return Err((StatusCode::NOT_FOUND, "not found".to_owned()));
        }
        let file = fs::File::open(&abs)
            .map_err(|_| (StatusCode::NOT_FOUND, "not found".to_owned()))?;
        let name = abs
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("file")
            .to_owned();
        let ext = ext_lower(&abs);
        let mime = mime_for(&abs);
        Ok::<_, (StatusCode, String)>((file, meta.len(), name, ext, mime))
    })
    .await
    .unwrap_or_else(|_| Err((IO, "파일 조회 작업이 중단되었습니다.".to_owned())));

    let (mut file, size, name, ext, mime) = match opened {
        Ok(v) => v,
        Err((code, msg)) => return json_err(code, msg).into_response(),
    };

    let encoded_name =
        percent_encoding::utf8_percent_encode(&name, percent_encoding::NON_ALPHANUMERIC);
    let disp_mode = if dl || mime == "application/octet-stream" {
        "attachment"
    } else {
        "inline"
    };
    let mut builder = Response::builder()
        .header("content-type", mime)
        .header("accept-ranges", "bytes")
        .header("cache-control", "no-store")
        .header("x-content-type-options", "nosniff")
        .header(
            "content-disposition",
            format!("{disp_mode}; filename*=UTF-8''{encoded_name}"),
        );
    if matches!(ext.as_str(), "html" | "htm" | "svg") {
        builder = builder.header(
            "content-security-policy",
            "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms",
        );
    }

    let mut len = size;
    if let Some(rh) = range_hdr {
        let Some((start, end)) = parse_range(&rh, size) else {
            return (
                StatusCode::RANGE_NOT_SATISFIABLE,
                [("content-range", format!("bytes */{size}"))],
            )
                .into_response();
        };
        let seek_res = tokio::task::spawn_blocking(move || {
            file.seek(SeekFrom::Start(start)).map(|_| file)
        })
        .await;
        file = match seek_res {
            Ok(Ok(f)) => f,
            _ => return json_err(IO, "파일을 읽을 수 없습니다.").into_response(),
        };
        len = end - start;
        builder = builder
            .status(StatusCode::PARTIAL_CONTENT)
            .header("content-range", format!("bytes {start}-{}/{size}", end - 1));
    }

    let body_stream = futures_util::stream::try_unfold((file, len), |(mut f, left)| async move {
        if left == 0 {
            return Ok::<_, std::io::Error>(None);
        }
        tokio::task::spawn_blocking(move || {
            let chunk = left.min(64 * 1024) as usize;
            let mut buf = vec![0u8; chunk];
            f.read_exact(&mut buf)?;
            Ok(Some((buf, (f, left - chunk as u64))))
        })
        .await
        .map_err(std::io::Error::other)?
    });

    match builder
        .header("content-length", len)
        .body(Body::from_stream(body_stream))
    {
        Ok(resp) => resp,
        Err(_) => json_err(IO, "응답을 생성할 수 없습니다.").into_response(),
    }
}

async fn post_account(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let account_raw = text(&body["account"]).trim().to_owned();
    let res = tokio::task::spawn_blocking(move || {
        let (dir, _) = by_slug(&slug)?;
        let saved = if account_raw.is_empty() || account_raw == "default" {
            None
        } else {
            Some(account_raw)
        };
        let saved_for_update = saved.clone();
        update_state(&dir, |state| {
            state["director_account"] = match &saved_for_update {
                Some(v) => json!(v),
                None => V::Null,
            };
        })?;
        Ok::<V, StatusCode>(json!({
            "ok": true,
            "account": saved.unwrap_or_else(|| "default".to_owned()),
        }))
    })
    .await
    .unwrap_or(Err(IO));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(c) => status_reply(c),
    }
}

async fn post_goal(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let goal = text(&body["goal"]).to_owned();
    let res = tokio::task::spawn_blocking(move || {
        if !PHASES.contains(&goal.as_str()) {
            return Err((BAD, "slug/goal".to_owned()));
        }
        let (dir, _) = by_slug(&slug).map_err(|_| (BAD, "slug/goal".to_owned()))?;
        apply_goal(&dir, &goal).map_err(|c| (c, "목표를 저장할 수 없습니다.".to_owned()))?;
        Ok::<V, (StatusCode, String)>(json!({ "ok": true }))
    })
    .await
    .unwrap_or_else(|_| Err((IO, "목표 변경 작업이 중단되었습니다.".to_owned())));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err((code, msg)) => json_err(code, msg),
    }
}

async fn post_control(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let action = text(&body["action"]).to_owned();
    let res = tokio::task::spawn_blocking(move || {
        let (dir, _) = by_slug(&slug).map_err(|c| (c, "no such project".to_owned()))?;
        if action != "pause" && action != "resume" {
            return Err((BAD, "action must be pause|resume".to_owned()));
        }
        apply_control(&dir, &action).map_err(|c| (c, "상태를 변경할 수 없습니다.".to_owned()))?;
        Ok::<V, (StatusCode, String)>(json!({ "ok": true }))
    })
    .await
    .unwrap_or_else(|_| Err((IO, "제어 작업이 중단되었습니다.".to_owned())));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err((code, msg)) => json_err(code, msg),
    }
}

async fn post_msg(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let msg_text = text(&body["text"]).to_owned();
    let res = tokio::task::spawn_blocking(move || {
        if msg_text.trim().is_empty() {
            return Err((BAD, "slug and text required".to_owned()));
        }
        let (dir, _) = by_slug(&slug).map_err(|_| (BAD, "slug and text required".to_owned()))?;
        append_inbox(&dir, &msg_text, "사용자")
            .map_err(|c| (c, "INBOX.md에 기록할 수 없습니다.".to_owned()))?;
        Ok::<V, (StatusCode, String)>(json!({
            "ok": true,
            "delivered": false,
            "queued": true,
        }))
    })
    .await
    .unwrap_or_else(|_| Err((IO, "메시지 기록 작업이 중단되었습니다.".to_owned())));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err((code, msg)) => json_err(code, msg),
    }
}

async fn post_submit(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let res = tokio::task::spawn_blocking(move || {
        let (dir, state) = by_slug(&slug).map_err(|c| (c, "no such project".to_owned()))?;
        let eligible = state["gates"]["P9_review"]["passed"] == true
            || state["phase"] == "P9_review"
            || state["status"] == "done";
        if !eligible {
            return Err((
                BAD,
                "최종 리뷰(P9)까지 끝난 연구만 투고 준비로 넘어갈 수 있습니다".to_owned(),
            ));
        }
        let pause = dir.join("research").join("PAUSE");
        match fs::remove_file(&pause) {
            Ok(()) => {}
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err((IO, "PAUSE 파일을 제거할 수 없습니다.".to_owned())),
        }
        update_state(&dir, |s| {
            ensure_config_obj(s);
            s["config"]["goal"] = json!("P10_submission");
            s["status"] = json!("running");
            s["phase"] = json!("P10_submission");
            s["next_action"] = json!("투고 패키지 준비 (P10)");
            s["wake_at"] = V::Null;
            s["blocked_reason"] = V::Null;
        })
        .map_err(|c| (c, "상태를 업데이트할 수 없습니다.".to_owned()))?;
        append_inbox(&dir, SUBMIT_MSG, "대시보드")
            .map_err(|c| (c, "INBOX.md에 기록할 수 없습니다.".to_owned()))?;
        Ok::<V, (StatusCode, String)>(json!({ "ok": true }))
    })
    .await
    .unwrap_or_else(|_| Err((IO, "투고 준비 전환 작업이 중단되었습니다.".to_owned())));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err((code, msg)) => json_err(code, msg),
    }
}

async fn post_new(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let res = tokio::task::spawn_blocking(move || {
        let projects_root =
            registry().map_err(|c| (c, "연구 프로젝트 루트를 확인할 수 없습니다.".to_owned()))?;
        create_project_in(&projects_root, &body)
    })
    .await
    .unwrap_or_else(|_| Err((IO, "프로젝트 생성 작업이 중단되었습니다.".to_owned())));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err((code, msg)) => json_err(code, msg),
    }
}

async fn post_folder(headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let res = tokio::task::spawn_blocking(move || {
        let (dir, _) = by_slug(&slug)?;
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            Command::new("explorer.exe")
                .arg(&dir)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .creation_flags(0x0800_0000)
                .spawn()
                .map_err(|_| IO)?;
            return Ok::<V, StatusCode>(json!({ "ok": true }));
        }
        #[cfg(not(windows))]
        {
            let _ = dir;
            Err::<V, StatusCode>(StatusCode::NOT_IMPLEMENTED)
        }
    })
    .await
    .unwrap_or(Err(IO));
    match res {
        Ok(v) => (StatusCode::OK, Json(v)),
        Err(c) => status_reply(c),
    }
}

async fn post_open(State(h): State<Hub>, headers: HeaderMap, Json(body): Json<V>) -> Reply {
    if !sessions::local(&headers) {
        return forbidden();
    }
    let slug = text(&body["slug"]).to_owned();
    let found = tokio::task::spawn_blocking(move || by_slug(&slug).map(|(dir, _)| (dir, slug)))
        .await
        .unwrap_or(Err(IO));
    let (dir, slug) = match found {
        Ok(pair) => pair,
        Err(c) => return status_reply(c),
    };
    let target_norm = norm_path(&dir);
    if let Ok((terms, _)) = h.host.display(&h.auth.token).await {
        for term in terms {
            if !term["exited"].is_null() {
                continue;
            }
            let cwd = term["cwd"].as_str().unwrap_or_default();
            if !cwd.is_empty() && norm_path(Path::new(cwd)) == target_norm {
                return (StatusCode::OK, Json(json!({ "term": term["id"] })));
            }
        }
    }
    (
        StatusCode::OK,
        Json(json!({ "ok": true, "slug": slug, "dir": dir })),
    )
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/api/research/detail", get(get_detail))
        .route("/api/research/file", get(get_file))
        .route("/api/research/raw", get(get_raw))
        .route("/api/research/account", post(post_account))
        .route("/api/research/goal", post(post_goal))
        .route("/api/research/control", post(post_control))
        .route("/api/research/msg", post(post_msg))
        .route("/api/research/submit", post(post_submit))
        .route("/api/research/new", post(post_new))
        .route("/api/research/folder", post(post_folder))
        .route("/api/research/open", post(post_open))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seed_project(root: &Path, slug: &str) -> PathBuf {
        let dir = root.join(slug);
        let r = dir.join("research");
        fs::create_dir_all(&r).unwrap();
        let state = json!({
            "version": 1,
            "project": "Test Paper",
            "slug": slug,
            "status": "running",
            "phase": "P0_idea",
            "config": { "goal": "P9_review" },
            "gates": { "P9_review": { "passed": false } },
            "autopilot": { "noProgress": 3 }
        });
        fs::write(r.join("state.json"), serde_json::to_vec_pretty(&state).unwrap()).unwrap();
        fs::write(r.join("BRIEF.md"), "# Brief\nhello\n").unwrap();
        fs::write(r.join("INBOX.md"), "# Inbox\n").unwrap();
        dir
    }

    #[test]
    fn list_outputs_filters_skips_and_excludes_state() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = seed_project(tmp.path(), "alpha");
        fs::create_dir_all(dir.join(".git")).unwrap();
        fs::write(dir.join(".git/config.txt"), "secret").unwrap();
        fs::create_dir_all(dir.join("node_modules/pkg")).unwrap();
        fs::write(dir.join("node_modules/pkg/index.js"), "skip").unwrap();
        fs::create_dir_all(dir.join("paper")).unwrap();
        fs::write(dir.join("paper/main.tex"), "\\section{A}").unwrap();
        fs::write(dir.join("paper/fig.png"), b"\x89PNG").unwrap();
        fs::write(dir.join("paper/ignore.bin"), b"\x00\x01").unwrap();
        fs::write(dir.join("research/.harness.log"), "log").unwrap();

        let (items, errors) = list_outputs(&dir);
        assert_eq!(errors, 0);
        let paths: Vec<&str> = items.iter().filter_map(|v| v["path"].as_str()).collect();
        assert!(paths.contains(&"paper/main.tex"));
        assert!(paths.contains(&"paper/fig.png"));
        assert!(paths.contains(&"research/BRIEF.md"));
        assert!(!paths.iter().any(|p| p.contains(".git")));
        assert!(!paths.iter().any(|p| p.contains("node_modules")));
        assert!(!paths.iter().any(|p| p.ends_with("state.json")));
        assert!(!paths.iter().any(|p| p.ends_with(".harness.log")));
        assert!(!paths.iter().any(|p| p.ends_with("ignore.bin")));
    }

    #[test]
    fn safe_project_file_blocks_traversal_and_git() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = seed_project(tmp.path(), "beta");
        fs::create_dir_all(dir.join(".git")).unwrap();
        fs::write(dir.join(".git/HEAD"), "ref: refs/heads/main").unwrap();
        fs::create_dir_all(dir.join(".claude")).unwrap();
        fs::write(dir.join(".claude/settings.json"), "{}").unwrap();
        fs::write(tmp.path().join(".token"), "secret").unwrap();

        assert!(safe_project_file(&dir, "research/BRIEF.md").is_ok());
        assert!(safe_project_file(&dir, "../.token").is_err());
        assert!(safe_project_file(&dir, "research/../../.token").is_err());
        assert!(safe_project_file(&dir, ".git/HEAD").is_err());
        assert!(safe_project_file(&dir, ".claude/settings.json").is_err());
        assert!(safe_project_file(&dir, "").is_err());
    }

    #[test]
    fn pause_and_resume_toggle_file_and_state() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = seed_project(tmp.path(), "gamma");
        let pause = dir.join("research/PAUSE");

        apply_control(&dir, "pause").unwrap();
        assert!(pause.is_file());
        let st = sessions::disk::File::open(dir.join("research/state.json"))
            .unwrap()
            .read()
            .unwrap()
            .unwrap();
        assert_eq!(st["status"], "paused");

        apply_control(&dir, "resume").unwrap();
        assert!(!pause.exists());
        let st = sessions::disk::File::open(dir.join("research/state.json"))
            .unwrap()
            .read()
            .unwrap()
            .unwrap();
        assert_eq!(st["status"], "running");
        assert_eq!(st["autopilot"]["noProgress"], 0);
    }

    #[test]
    fn msg_appends_to_inbox() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = seed_project(tmp.path(), "delta");
        append_inbox(&dir, "실험 조건 변경해 주세요", "사용자").unwrap();
        let inbox = fs::read_to_string(dir.join("research/INBOX.md")).unwrap();
        assert!(inbox.contains("사용자 (unread)"));
        assert!(inbox.contains("실험 조건 변경해 주세요"));
    }

    #[test]
    fn goal_validation_and_update() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = seed_project(tmp.path(), "epsilon");
        assert_eq!(apply_goal(&dir, "P99_invalid"), Err(BAD));
        apply_goal(&dir, "P9_review").unwrap();
        let st = sessions::disk::File::open(dir.join("research/state.json"))
            .unwrap()
            .read()
            .unwrap()
            .unwrap();
        assert_eq!(st["config"]["goal"], "P9_review");
        let inbox = fs::read_to_string(dir.join("research/INBOX.md")).unwrap();
        assert!(inbox.contains("P9_review"));
    }

    #[test]
    fn create_project_initializes_scaffold() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("projects");
        let err = create_project_in(&root, &json!({ "name": "Only Name" })).unwrap_err();
        assert_eq!(err.0, BAD);

        let out = create_project_in(
            &root,
            &json!({ "name": "My Study 2026", "direction": "Investigate routing" }),
        )
        .unwrap();
        assert_eq!(out["ok"], true);
        assert_eq!(out["slug"], "my-study-2026");
        let dir = PathBuf::from(out["dir"].as_str().unwrap());
        assert!(dir.join("research/state.json").is_file());
        assert!(dir.join("research/BRIEF.md").is_file());
        assert!(dir.join("research/INBOX.md").is_file());
        let st = sessions::disk::File::open(dir.join("research/state.json"))
            .unwrap()
            .read()
            .unwrap()
            .unwrap();
        assert_eq!(st["project"], "My Study 2026");
        assert_eq!(st["config"]["goal"], "P9_review");
    }
}

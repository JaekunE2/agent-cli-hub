use super::Hub;
use axum::{
    Json, Router,
    extract::Query,
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde_json::{Value, json};
use std::{
    collections::{HashMap, HashSet},
    ffi::OsString,
    fs,
    path::{Path, PathBuf},
    process::{Command, Stdio},
};

#[allow(dead_code)]
pub(crate) const GFLOW_IMAGE_MODELS: &[(&str, &str)] = &[
    ("nano2", "이미지 · Nano Banana 2.1 (기본)"),
    ("nano-pro", "이미지 · Nano Banana Pro"),
    ("nano2-lite", "이미지 · Nano Banana 2 Lite"),
    ("imagen4", "이미지 · Imagen 4"),
];

#[allow(dead_code)]
pub(crate) const GFLOW_VIDEO_MODELS: &[(&str, &str)] = &[
    ("omni-1.2-flash", "영상 · Omni 1.2 Flash (최대 15초)"),
    ("veo-lite", "영상 · Veo 3.1 Lite (최대 8초)"),
    ("veo-fast", "영상 · Veo 3.1 Fast (최대 8초)"),
    ("veo-quality", "영상 · Veo 3.1 Quality (최대 8초)"),
    ("omni-flash", "영상 · Omni Flash (최대 10초)"),
];

#[allow(dead_code)]
pub(crate) const GFLOW_ASPECTS: &[(&str, &str)] = &[
    ("16:9", "가로 (16:9)"),
    ("9:16", "세로 (9:16)"),
    ("1:1", "정사각 (1:1 · 이미지)"),
    ("4:3", "4:3 (이미지)"),
    ("3:4", "3:4 (이미지)"),
];

#[allow(dead_code)]
const VIDEO_ASPECTS: &[&str] = &["16:9", "9:16"];
#[allow(dead_code)]
const IMAGE_ASPECTS: &[&str] = &["16:9", "9:16", "1:1", "4:3", "3:4"];
#[allow(dead_code)]
const OVERLAY_POPUP_HINT: &str = "Flow 웹(https://flow.google.com/)의 초기 안내 팝업이 버튼을 가리고 있습니다. 브라우저에서 팝업을 한 번 닫은 뒤 다시 시도하세요 (크레딧 미차감).";

#[allow(dead_code)]
const URI_COMPONENT_ENCODE_SET: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

#[allow(dead_code)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct GflowArgs {
    pub args: Vec<String>,
    pub video: bool,
    pub model: String,
    pub aspect: String,
}

#[allow(dead_code)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct GflowFile {
    pub name: String,
    pub path: String,
    pub url: String,
    pub kind: &'static str,
}

#[allow(dead_code)]
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct GflowResult {
    pub reply: String,
    pub files: Vec<GflowFile>,
    pub model: String,
    pub aspect: String,
    pub video: bool,
    pub profile: String,
}

#[allow(dead_code)]
pub(crate) fn cli_options() -> Value {
    let mut models = Vec::with_capacity(GFLOW_IMAGE_MODELS.len() + GFLOW_VIDEO_MODELS.len());
    for &(id, label) in GFLOW_IMAGE_MODELS.iter().chain(GFLOW_VIDEO_MODELS.iter()) {
        models.push(json!({ "id": id, "label": label }));
    }
    let efforts: Vec<Value> = GFLOW_ASPECTS
        .iter()
        .map(|&(id, label)| json!({ "id": id, "label": label }))
        .collect();
    json!({
        "defaultModel": "nano2",
        "models": models,
        "efforts": efforts,
    })
}

#[allow(dead_code)]
pub(crate) fn is_video_model(model: &str) -> bool {
    let normalized = model.trim().to_ascii_lowercase();
    GFLOW_VIDEO_MODELS.iter().any(|&(id, _)| id == normalized)
}

#[allow(dead_code)]
fn is_image_model(model: &str) -> bool {
    GFLOW_IMAGE_MODELS.iter().any(|&(id, _)| id == model)
}

#[allow(dead_code)]
fn has_ref_image_ext(path: &str) -> bool {
    Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "png" | "jpg" | "jpeg" | "webp"))
}

#[allow(dead_code)]
fn is_media_ext(path: &Path) -> bool {
    media_mime(path).is_some()
}

fn media_mime(path: &Path) -> Option<&'static str> {
    match path
        .extension()
        .and_then(|e| e.to_str())?
        .to_ascii_lowercase()
        .as_str()
    {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "mp4" => Some("video/mp4"),
        "webm" => Some("video/webm"),
        "mov" => Some("video/quicktime"),
        _ => None,
    }
}

fn is_video_ext(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| matches!(e.to_ascii_lowercase().as_str(), "mp4" | "webm" | "mov"))
}

#[allow(dead_code)]
fn strip_outer_quotes(s: &str) -> &str {
    let trimmed = s.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        &trimmed[1..trimmed.len() - 1]
    } else {
        trimmed
    }
}

#[allow(dead_code)]
pub(crate) fn build_gflow_args(
    prompt: &str,
    model: &str,
    aspect: &str,
    profile: &str,
    out_dir: &Path,
    ref_paths: &[String],
) -> Result<GflowArgs, String> {
    let chosen_model = if model.trim().is_empty() {
        "nano2".to_string()
    } else {
        model.trim().to_ascii_lowercase()
    };
    let video = is_video_model(&chosen_model);
    let safe_model = if video {
        if GFLOW_VIDEO_MODELS.iter().any(|&(id, _)| id == chosen_model) {
            chosen_model
        } else {
            "omni-1.2-flash".to_string()
        }
    } else if is_image_model(&chosen_model) {
        chosen_model
    } else {
        "nano2".to_string()
    };

    let raw_aspect = aspect.trim();
    let safe_aspect = if video {
        if VIDEO_ASPECTS.contains(&raw_aspect) {
            raw_aspect.to_string()
        } else {
            "16:9".to_string()
        }
    } else if IMAGE_ASPECTS.contains(&raw_aspect) {
        raw_aspect.to_string()
    } else {
        "16:9".to_string()
    };

    let out_str = out_dir.to_string_lossy().into_owned();
    let mut args = if video {
        vec![
            "video".to_string(),
            "generate".to_string(),
            prompt.to_string(),
            "--model".to_string(),
            safe_model.clone(),
            "--aspect".to_string(),
            safe_aspect.clone(),
            "--out-dir".to_string(),
            out_str,
            "--json".to_string(),
        ]
    } else {
        vec![
            "image".to_string(),
            "generate".to_string(),
            prompt.to_string(),
            "--model".to_string(),
            safe_model.clone(),
            "--aspect".to_string(),
            safe_aspect.clone(),
            "--out".to_string(),
            out_str,
            "--json".to_string(),
        ]
    };

    if !profile.is_empty() {
        args.push("--profile".to_string());
        args.push(profile.to_string());
    }

    let initial_frame = video && safe_model == "veo-quality";
    let max_refs = if initial_frame { 1 } else { 3 };
    if ref_paths.len() > max_refs {
        return Err(if initial_frame {
            "Veo Quality에는 시작 이미지 한 장만 첨부할 수 있습니다.".to_string()
        } else {
            "Google Flow에는 이미지를 최대 3장까지 첨부할 수 있습니다.".to_string()
        });
    }

    for raw_ref in ref_paths {
        let ref_path = strip_outer_quotes(raw_ref);
        if !has_ref_image_ext(ref_path) || !fs::metadata(ref_path).is_ok_and(|m| m.is_file()) {
            return Err(
                "첨부 이미지를 읽을 수 없습니다. PNG, JPEG 또는 WebP 파일을 다시 첨부하세요."
                    .to_string(),
            );
        }
        args.push(if initial_frame {
            "--initial-frame".to_string()
        } else {
            "--ref".to_string()
        });
        args.push(ref_path.to_string());
    }

    Ok(GflowArgs {
        args,
        video,
        model: safe_model,
        aspect: safe_aspect,
    })
}

#[allow(dead_code)]
fn home_dir() -> Option<PathBuf> {
    if cfg!(windows) {
        std::env::var_os("USERPROFILE")
            .filter(|v| !v.is_empty())
            .or_else(|| std::env::var_os("HOME").filter(|v| !v.is_empty()))
    } else {
        std::env::var_os("HOME")
            .filter(|v| !v.is_empty())
            .or_else(|| std::env::var_os("USERPROFILE").filter(|v| !v.is_empty()))
    }
    .map(PathBuf::from)
}

#[allow(dead_code)]
fn is_python_version_dir(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower
        .strip_prefix("python")
        .is_some_and(|rest| rest.bytes().next().is_some_and(|b| b.is_ascii_digit()))
}

#[allow(dead_code)]
fn find_exe_in_dir(dir: &Path, stem: &str) -> Option<PathBuf> {
    let exts: &[&str] = if cfg!(windows) {
        &[".exe", ".cmd", ""]
    } else {
        &[""]
    };
    for ext in exts {
        let cand = dir.join(format!("{stem}{ext}"));
        if fs::metadata(&cand).is_ok_and(|m| m.is_file()) {
            return Some(cand);
        }
    }
    None
}

#[allow(dead_code)]
pub(crate) fn find_gflow_exe() -> PathBuf {
    let mut dirs = Vec::new();
    if let Some(path_var) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path_var));
    }

    if cfg!(windows) {
        let home = home_dir();
        let app_data = std::env::var_os("APPDATA")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .or_else(|| home.as_ref().map(|h| h.join("AppData").join("Roaming")));
        let local_app_data = std::env::var_os("LOCALAPPDATA")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .or_else(|| home.as_ref().map(|h| h.join("AppData").join("Local")));
        let roots = [
            app_data.map(|p| p.join("Python")),
            local_app_data.map(|p| p.join("Programs").join("Python")),
        ];
        for root in roots.into_iter().flatten() {
            let Ok(entries) = fs::read_dir(root) else {
                continue;
            };
            let mut scripts_dirs = Vec::new();
            for entry in entries.flatten() {
                if !entry.file_type().is_ok_and(|t| t.is_dir()) {
                    continue;
                }
                let name = entry.file_name();
                if name.to_str().is_some_and(is_python_version_dir) {
                    scripts_dirs.push(entry.path().join("Scripts"));
                }
            }
            scripts_dirs.sort();
            dirs.extend(scripts_dirs);
        }
    }

    if let Some(home) = home_dir() {
        dirs.push(home.join(".local").join("bin"));
    }

    for dir in dirs {
        if let Some(found) = find_exe_in_dir(&dir, "gflow") {
            return found;
        }
    }

    PathBuf::from("gflow")
}

#[allow(dead_code)]
fn contains_ascii_case_insensitive(haystack: &str, needle: &str) -> bool {
    let h = haystack.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() || h.len() < n.len() {
        return false;
    }
    h.windows(n.len()).any(|w| w.eq_ignore_ascii_case(n))
}

#[allow(dead_code)]
pub(crate) fn parse_gflow_error(stdout: &str, stderr: &str) -> String {
    if let (Some(i), Some(j)) = (stdout.find('{'), stdout.rfind('}')) {
        if i < j {
            if let Ok(parsed) = serde_json::from_str::<Value>(&stdout[i..=j]) {
                if let Some(err_obj) = parsed.get("error").or_else(|| parsed.get("problem")) {
                    let detail = err_obj.get("detail").and_then(Value::as_str).unwrap_or("");
                    if contains_ascii_case_insensitive(detail, "cdk-overlay-backdrop") {
                        return OVERLAY_POPUP_HINT.to_string();
                    }
                    let joined: String = ["title", "detail", "remediation_hint"]
                        .into_iter()
                        .filter_map(|k| err_obj.get(k).and_then(Value::as_str))
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join(" — ")
                        .chars()
                        .take(320)
                        .collect();
                    if !joined.is_empty() {
                        return joined;
                    }
                }
            }
        }
    }

    let raw = if !stderr.trim().is_empty() {
        stderr
    } else {
        stdout
    };
    let lines: Vec<&str> = raw.trim().lines().collect();
    let start = lines.len().saturating_sub(3);
    lines[start..].join(" ").chars().take(260).collect()
}

#[allow(dead_code)]
pub(crate) fn run_gflow_direct(
    prompt: &str,
    model: &str,
    aspect: &str,
    profile: &str,
    ref_paths: &[String],
    uploads_dir: &Path,
) -> Result<GflowResult, String> {
    let exe = find_gflow_exe();
    run_gflow_with_exe(&exe, prompt, model, aspect, profile, ref_paths, uploads_dir)
}

#[allow(dead_code)]
fn run_gflow_with_exe(
    gflow_exe: &Path,
    prompt: &str,
    model: &str,
    aspect: &str,
    profile: &str,
    ref_paths: &[String],
    uploads_dir: &Path,
) -> Result<GflowResult, String> {
    let day = chrono::Utc::now().format("%Y%m%d").to_string();
    let out_dir = uploads_dir.join("gflow").join(&day);
    fs::create_dir_all(&out_dir).map_err(|e| format!("gflow 출력 폴더 생성 실패: {e}"))?;

    let before: HashSet<OsString> = fs::read_dir(&out_dir)
        .map_err(|e| format!("gflow 출력 폴더 조회 실패: {e}"))?
        .flatten()
        .map(|entry| entry.file_name())
        .collect();

    let built = build_gflow_args(prompt, model, aspect, profile, &out_dir, ref_paths)?;

    let mut cmd = Command::new(gflow_exe);
    cmd.args(&built.args)
        .env_remove("NO_COLOR")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }

    let output = cmd
        .output()
        .map_err(|e| format!("gflow 실행 실패: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);

    let mut created_entries: Vec<(String, PathBuf)> = fs::read_dir(&out_dir)
        .map_err(|e| format!("gflow 출력 폴더 조회 실패: {e}"))?
        .flatten()
        .filter_map(|entry| {
            let os_name = entry.file_name();
            if before.contains(&os_name) {
                return None;
            }
            let full = entry.path();
            if !is_media_ext(&full) {
                return None;
            }
            Some((os_name.to_string_lossy().into_owned(), full))
        })
        .collect();
    created_entries.sort_by(|a, b| a.0.cmp(&b.0));

    let created: Vec<GflowFile> = created_entries
        .into_iter()
        .map(|(name, full)| {
            let encoded =
                utf8_percent_encode(&format!("{day}/{name}"), URI_COMPONENT_ENCODE_SET).to_string();
            let kind = if is_video_ext(&full) { "video" } else { "image" };
            GflowFile {
                name,
                path: full.to_string_lossy().into_owned(),
                url: format!("/api/gflow/media?file={encoded}"),
                kind,
            }
        })
        .collect();

    if !output.status.success() && created.is_empty() {
        let detail = parse_gflow_error(&stdout, &stderr);
        return Err(if detail.is_empty() {
            "gflow 생성 실패".to_string()
        } else {
            format!("gflow 생성 실패: {detail}")
        });
    }

    let kind_label = if built.video { "영상" } else { "이미지" };
    let profile_suffix = if profile.is_empty() {
        String::new()
    } else {
        format!(" · `{profile}`")
    };
    let mut lines = vec![format!(
        "**gflow ({kind_label} · {} · {})**{profile_suffix}",
        built.model, built.aspect
    )];
    if built.args.iter().any(|a| a == "--initial-frame") {
        lines.push("입력 이미지: 시작 프레임 1장".to_string());
    } else if built.args.iter().any(|a| a == "--ref") {
        lines.push(format!("입력 이미지: 참조 {}장", ref_paths.len()));
    }

    if !created.is_empty() {
        for f in &created {
            if f.kind == "image" {
                lines.push(format!("\n![{}]({})\n\n파일: `{}`", f.name, f.url, f.path));
            } else {
                lines.push(format!(
                    "\n[생성된 영상 열기 ({})]({})\n\n파일: `{}`",
                    f.name, f.url, f.path
                ));
            }
        }
    } else {
        let raw = if !stdout.trim().is_empty() {
            stdout.as_ref()
        } else if !stderr.trim().is_empty() {
            stderr.as_ref()
        } else {
            "생성이 완료되었습니다."
        };
        let summary: String = raw.trim().chars().take(1200).collect();
        lines.push(format!("\n{summary}"));
    }

    Ok(GflowResult {
        reply: lines.join("\n"),
        files: created,
        model: built.model,
        aspect: built.aspect,
        video: built.video,
        profile: profile.to_string(),
    })
}

fn valid_media_rel(rel: &str) -> bool {
    !rel.is_empty()
        && !rel.contains("..")
        && rel
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'/' | b'-'))
}

fn json_error(status: StatusCode, msg: &str) -> Response {
    (status, Json(json!({ "error": msg }))).into_response()
}

fn read_media_file(rel: &str) -> Result<(&'static str, Vec<u8>), (StatusCode, &'static str)> {
    let root = Path::new("uploads").join("gflow");
    let canon_root = fs::canonicalize(&root).map_err(|_| (StatusCode::NOT_FOUND, "media not found"))?;
    let canon_target = fs::canonicalize(root.join(rel))
        .map_err(|_| (StatusCode::NOT_FOUND, "media not found"))?;
    if !canon_target.starts_with(&canon_root)
        || !fs::metadata(&canon_target).is_ok_and(|m| m.is_file())
    {
        return Err((StatusCode::NOT_FOUND, "media not found"));
    }
    let Some(mime) = media_mime(&canon_target) else {
        return Err((StatusCode::FORBIDDEN, "unsupported media type"));
    };
    let bytes =
        fs::read(&canon_target).map_err(|_| (StatusCode::NOT_FOUND, "media not found"))?;
    Ok((mime, bytes))
}

async fn get_media(Query(q): Query<HashMap<String, String>>) -> Response {
    let raw = q.get("file").map(String::as_str).unwrap_or("");
    let normalized = raw.replace('\\', "/");
    let rel = normalized.trim_start_matches('/').to_string();
    if !valid_media_rel(&rel) {
        return json_error(StatusCode::BAD_REQUEST, "invalid media path");
    }

    match tokio::task::spawn_blocking(move || read_media_file(&rel)).await {
        Ok(Ok((mime, bytes))) => {
            let len = bytes.len().to_string();
            let mut resp = (StatusCode::OK, bytes).into_response();
            let headers = resp.headers_mut();
            headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(mime));
            if let Ok(cl) = HeaderValue::from_str(&len) {
                headers.insert(header::CONTENT_LENGTH, cl);
            }
            headers.insert(
                header::CACHE_CONTROL,
                HeaderValue::from_static("private, max-age=86400"),
            );
            resp
        }
        Ok(Err((status, msg))) => json_error(status, msg),
        Err(_) => json_error(StatusCode::NOT_FOUND, "media not found"),
    }
}

pub(crate) fn router() -> Router<Hub> {
    Router::new().route("/api/gflow/media", get(get_media))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touch(path: &Path) {
        fs::write(path, b"img").unwrap();
    }

    #[test]
    fn is_video_model_matches_video_ids_case_insensitively() {
        assert!(is_video_model("omni-1.2-flash"));
        assert!(is_video_model("  VEO-QUALITY  "));
        assert!(is_video_model("veo-lite"));
        assert!(is_video_model("veo-fast"));
        assert!(is_video_model("omni-flash"));
        assert!(!is_video_model("nano2"));
        assert!(!is_video_model("imagen4"));
        assert!(!is_video_model("unknown-model"));
        assert!(!is_video_model(""));

        let opts = cli_options();
        assert_eq!(opts["defaultModel"], "nano2");
        assert_eq!(opts["models"].as_array().unwrap().len(), 9);
        assert_eq!(opts["efforts"].as_array().unwrap().len(), 5);
    }

    #[test]
    fn build_gflow_args_image_video_defaults_and_profile() {
        let dir = tempfile::tempdir().unwrap();
        let ref1 = dir.path().join("a.png");
        let ref2 = dir.path().join("b.JPEG");
        let ref3 = dir.path().join("c.webp");
        touch(&ref1);
        touch(&ref2);
        touch(&ref3);
        let quoted_ref1 = format!("\"{}\"", ref1.display());

        let img = build_gflow_args(
            "a cat",
            "unknown-image",
            "4:3",
            "acct1",
            dir.path(),
            &[
                quoted_ref1,
                ref2.to_string_lossy().into_owned(),
                ref3.to_string_lossy().into_owned(),
            ],
        )
        .unwrap();
        assert!(!img.video);
        assert_eq!(img.model, "nano2");
        assert_eq!(img.aspect, "4:3");
        let out_str = dir.path().to_string_lossy().into_owned();
        assert_eq!(
            &img.args[..10],
            &[
                "image",
                "generate",
                "a cat",
                "--model",
                "nano2",
                "--aspect",
                "4:3",
                "--out",
                out_str.as_str(),
                "--json",
            ][..]
        );
        assert!(img.args.windows(2).any(|w| w == ["--profile", "acct1"]));
        assert_eq!(img.args.iter().filter(|a| *a == "--ref").count(), 3);
        assert!(!img.args.iter().any(|a| a == "--initial-frame"));

        let vid = build_gflow_args(
            "ocean wave",
            "veo-fast",
            "4:3",
            "",
            dir.path(),
            &[ref1.to_string_lossy().into_owned()],
        )
        .unwrap();
        assert!(vid.video);
        assert_eq!(vid.model, "veo-fast");
        assert_eq!(vid.aspect, "16:9");
        assert_eq!(vid.args[0], "video");
        assert_eq!(vid.args[7], "--out-dir");
        assert!(!vid.args.iter().any(|a| a == "--profile"));
        assert!(vid.args.windows(2).any(|w| w[0] == "--ref"));

        let veo_q = build_gflow_args(
            "sunrise",
            "veo-quality",
            "9:16",
            "",
            dir.path(),
            &[ref1.to_string_lossy().into_owned()],
        )
        .unwrap();
        assert!(veo_q.video);
        assert_eq!(veo_q.model, "veo-quality");
        assert_eq!(veo_q.aspect, "9:16");
        let ref1_str = ref1.to_string_lossy().into_owned();
        assert!(veo_q
            .args
            .windows(2)
            .any(|w| w == ["--initial-frame", ref1_str.as_str()]));
        assert!(!veo_q.args.iter().any(|a| a == "--ref"));
    }

    #[test]
    fn build_gflow_args_validates_ref_limits_ext_and_existence() {
        let dir = tempfile::tempdir().unwrap();
        let p1 = dir.path().join("1.png");
        let p2 = dir.path().join("2.png");
        let p3 = dir.path().join("3.png");
        let p4 = dir.path().join("4.png");
        let bad_ext = dir.path().join("doc.txt");
        let missing = dir.path().join("missing.png");
        for p in [&p1, &p2, &p3, &p4, &bad_ext] {
            touch(p);
        }

        let err_veo = build_gflow_args(
            "x",
            "veo-quality",
            "16:9",
            "",
            dir.path(),
            &[
                p1.to_string_lossy().into_owned(),
                p2.to_string_lossy().into_owned(),
            ],
        )
        .unwrap_err();
        assert!(err_veo.contains("Veo Quality"));

        let err_max = build_gflow_args(
            "x",
            "nano2",
            "16:9",
            "",
            dir.path(),
            &[
                p1.to_string_lossy().into_owned(),
                p2.to_string_lossy().into_owned(),
                p3.to_string_lossy().into_owned(),
                p4.to_string_lossy().into_owned(),
            ],
        )
        .unwrap_err();
        assert!(err_max.contains("최대 3장"));

        let err_ext = build_gflow_args(
            "x",
            "nano2",
            "16:9",
            "",
            dir.path(),
            &[bad_ext.to_string_lossy().into_owned()],
        )
        .unwrap_err();
        assert!(err_ext.contains("PNG, JPEG 또는 WebP"));

        let err_missing = build_gflow_args(
            "x",
            "nano2",
            "16:9",
            "",
            dir.path(),
            &[missing.to_string_lossy().into_owned()],
        )
        .unwrap_err();
        assert!(err_missing.contains("PNG, JPEG 또는 WebP"));
    }

    #[test]
    fn parse_gflow_error_handles_overlay_structured_json_and_stderr() {
        let overlay = r#"log prefix {"problem":{"detail":"intercepted by <div class=\"cdk-overlay-backdrop\">"}} trailing"#;
        assert_eq!(parse_gflow_error(overlay, "ignored stderr"), OVERLAY_POPUP_HINT);

        let structured = r#"{"error":{"title":"Quota exceeded","detail":"No credits left","remediation_hint":"Top up"}}"#;
        assert_eq!(
            parse_gflow_error(structured, ""),
            "Quota exceeded — No credits left — Top up"
        );

        let fallback = "line1\nline2\nline3\nline4";
        assert_eq!(parse_gflow_error("not json", fallback), "line2 line3 line4");
        assert_eq!(parse_gflow_error("stdout only", ""), "stdout only");
    }

    #[test]
    fn run_gflow_direct_with_mock_script_creates_media_and_formats_reply() {
        let dir = tempfile::tempdir().unwrap();
        let uploads = dir.path().join("uploads");

        #[cfg(windows)]
        let script = {
            let path = dir.path().join("mock-gflow.cmd");
            let body = "\
@echo off\r\n\
if defined NO_COLOR exit /b 9\r\n\
:loop\r\n\
if \"%~1\"==\"\" goto done\r\n\
if \"%~1\"==\"--out\" (\r\n\
  set \"OUTDIR=%~2\"\r\n\
  shift\r\n\
)\r\n\
shift\r\n\
goto loop\r\n\
:done\r\n\
if defined OUTDIR (\r\n\
  echo png-bytes> \"%OUTDIR%\\shot 1.png\"\r\n\
)\r\n\
echo {\"ok\":true}\r\n";
            fs::write(&path, body).unwrap();
            path
        };

        #[cfg(unix)]
        let script = {
            use std::os::unix::fs::PermissionsExt;
            let path = dir.path().join("mock-gflow.sh");
            let body = "\
#!/bin/sh\n\
if [ -n \"${NO_COLOR+x}\" ]; then exit 9; fi\n\
outdir=\"\"\n\
while [ \"$#\" -gt 0 ]; do\n\
  if [ \"$1\" = \"--out\" ]; then\n\
    outdir=\"$2\"\n\
    shift 2\n\
  else\n\
    shift\n\
  fi\n\
done\n\
if [ -n \"$outdir\" ]; then\n\
  printf 'png-bytes' > \"$outdir/shot 1.png\"\n\
fi\n\
echo '{\"ok\":true}'\n";
            fs::write(&path, body).unwrap();
            let mut perms = fs::metadata(&path).unwrap().permissions();
            perms.set_mode(0o755);
            fs::set_permissions(&path, perms).unwrap();
            path
        };

        let res = run_gflow_with_exe(&script, "draw mountain", "nano2", "16:9", "prof1", &[], &uploads)
            .unwrap();
        assert!(!res.video);
        assert_eq!(res.model, "nano2");
        assert_eq!(res.aspect, "16:9");
        assert_eq!(res.profile, "prof1");
        assert_eq!(res.files.len(), 1);
        assert_eq!(res.files[0].name, "shot 1.png");
        assert_eq!(res.files[0].kind, "image");
        assert!(res.files[0].url.starts_with("/api/gflow/media?file="));
        assert!(res.files[0].url.contains("shot%201.png"));
        assert!(res.reply.contains("**gflow (이미지 · nano2 · 16:9)** · `prof1`"));
        assert!(res.reply.contains("![shot 1.png](/api/gflow/media?file="));
    }

    #[test]
    fn valid_media_rel_rejects_traversal_and_invalid_chars() {
        assert!(valid_media_rel("20261230/sample.png"));
        assert!(valid_media_rel("20261230/a_b-c.mp4"));
        assert!(!valid_media_rel(""));
        assert!(!valid_media_rel("../.token"));
        assert!(!valid_media_rel("20261230/../secret.png"));
        assert!(!valid_media_rel("20261230/bad name.png"));
        assert!(!valid_media_rel("20261230/a?b=c.png"));
    }
}

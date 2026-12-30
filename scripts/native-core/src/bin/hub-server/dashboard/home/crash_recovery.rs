// Crash recovery: detect unclean boots (Kernel-Power 41) or system-initiated restarts
// (Windows Update: User32 1074 by SYSTEM), scan Claude transcripts that were mid-turn before
// the reboot, find lost local GPU queue tickets, and format the Telegram/log report.
use serde_json::{Value, json};
use std::{
    fs::{self, File},
    io::{Read, Seek, SeekFrom},
    path::Path,
    time::UNIX_EPOCH,
};

#[allow(dead_code)]
pub(crate) const MAX_RESUME: usize = 12;

#[allow(dead_code)]
pub(crate) const BUGCHECK: &[(u64, &str)] = &[
    (0x0A, "IRQL_NOT_LESS_OR_EQUAL"),
    (0x1A, "MEMORY_MANAGEMENT"),
    (0x1E, "KMODE_EXCEPTION_NOT_HANDLED"),
    (0x3B, "SYSTEM_SERVICE_EXCEPTION"),
    (0x50, "PAGE_FAULT_IN_NONPAGED_AREA"),
    (0x7E, "SYSTEM_THREAD_EXCEPTION_NOT_HANDLED"),
    (0xD1, "DRIVER_IRQL_NOT_LESS_OR_EQUAL"),
    (0xEF, "CRITICAL_PROCESS_DIED"),
    (0x116, "VIDEO_TDR_FAILURE"),
    (0x124, "WHEA_UNCORRECTABLE_ERROR"),
    (0x133, "DPC_WATCHDOG_VIOLATION"),
    (0x139, "KERNEL_SECURITY_CHECK_FAILURE"),
];

#[allow(dead_code)]
pub(crate) fn bugcheck_name(code: u64) -> Option<&'static str> {
    BUGCHECK.iter().find(|(c, _)| *c == code).map(|(_, n)| *n)
}

#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct CrashInfo {
    pub ev: Value,
    pub code: u64,
    pub kind: String,
    pub note: String,
    pub boot_t: i64,
    pub down_t: Option<i64>,
}

#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct TranscriptSession {
    pub id: String,
    pub t: i64,
    pub midturn: bool,
    pub after: u64,
    pub cwd: Option<String>,
    pub entry: Option<String>,
    pub title: String,
}

#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct TranscriptScan {
    pub sessions: Vec<TranscriptSession>,
    pub last_act: i64,
}

#[allow(dead_code)]
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct LostGpuTicket {
    pub label: String,
    pub requester_title: String,
}

#[allow(dead_code)]
fn parse_iso_ms(raw: &str) -> Option<i64> {
    chrono::DateTime::parse_from_rfc3339(raw.trim())
        .ok()
        .map(|dt| dt.timestamp_millis())
}

#[allow(dead_code)]
fn iso_from_ms(ms: i64) -> String {
    chrono::DateTime::from_timestamp_millis(ms)
        .unwrap_or_else(chrono::Utc::now)
        .to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

#[allow(dead_code)]
fn format_mm_dd_hh_mm(ms: i64) -> String {
    // local_time::offset() returns (utc - local) in minutes.
    let offset_min = crate::local_time::offset().unwrap_or(0);
    let local_ms = ms.saturating_sub(offset_min.saturating_mul(60_000));
    chrono::DateTime::from_timestamp_millis(local_ms)
        .map(|dt| dt.format("%m-%d %H:%M").to_string())
        .unwrap_or_default()
}

#[allow(dead_code)]
pub(crate) fn parse_ps_output(raw: &str) -> (Option<Value>, Option<i64>) {
    let mut boot: Option<i64> = None;
    let mut ev: Option<Value> = None;
    for line in raw.lines() {
        let trimmed = line.trim();
        if boot.is_none() {
            if let Some(idx) = trimmed.find("BOOT ") {
                let candidate = trimmed[idx + 5..].split_whitespace().next().unwrap_or("");
                if !candidate.is_empty() {
                    boot = parse_iso_ms(candidate);
                }
            }
        }
        if ev.is_none() && trimmed.starts_with('{') {
            ev = serde_json::from_str::<Value>(trimmed).ok();
        }
    }
    (ev, boot)
}

#[allow(dead_code)]
fn save_handled_at(state_path: &Path, iso: &str) {
    if let Some(parent) = state_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string_pretty(&json!({ "handledAt": iso })) {
        let _ = fs::write(state_path, text);
    }
}

#[allow(dead_code)]
pub(crate) fn detect_unclean_boot(state_path: &Path, raw_ps_output: &str) -> Option<CrashInfo> {
    let prev_handled = fs::read_to_string(state_path)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .and_then(|v| v["handledAt"].as_str().map(str::to_string))
        .filter(|s| !s.is_empty());

    let (ev_opt, boot) = parse_ps_output(raw_ps_output);
    let Some(ev) = ev_opt else {
        if prev_handled.is_none() {
            save_handled_at(state_path, &iso_from_ms(crate::usage::millis()));
        }
        return None;
    };

    let ev_iso = ev["t"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| iso_from_ms(crate::usage::millis()));
    let ev_t = parse_iso_ms(&ev_iso).unwrap_or_else(crate::usage::millis);
    save_handled_at(state_path, &ev_iso);

    if prev_handled.is_none() {
        return None;
    }

    let code = ev["code"]
        .as_u64()
        .or_else(|| ev["code"].as_f64().map(|f| f as u64))
        .unwrap_or(0);
    let kind = if ev["update"] == true {
        let by = ev["by"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or("업데이트");
        format!("Windows 자동 재시작({by})")
    } else if code != 0 {
        match bugcheck_name(code) {
            Some(name) => format!("블루스크린 0x{code:X} {name}"),
            None => format!("블루스크린 0x{code:X}"),
        }
    } else {
        "비정상 종료(전원 차단·멈춤·강제 종료)".to_string()
    };
    let note = format!(
        "[PC가 {kind}로 꺼졌다가 재부팅돼 세션이 자동 재개됨] 그 순간 진행 중이던 작업(백그라운드 셸·대기·ccd gpu 작업 포함)이 중단됐을 수 있습니다. 결과 파일과 ccd gpu 상태를 확인하고, 필요한 것은 다시 실행해 이어서 진행하세요."
    );
    let down_t = ev["down"].as_str().and_then(parse_iso_ms);
    Some(CrashInfo {
        ev,
        code,
        kind,
        note,
        boot_t: boot.unwrap_or(ev_t),
        down_t,
    })
}

#[cfg(windows)]
#[allow(dead_code)]
pub(crate) fn last_unclean_boot(since_iso: &str) -> (Option<Value>, Option<i64>) {
    use std::{
        os::windows::process::CommandExt,
        process::{Command, Stdio},
        time::{Duration, Instant},
    };

    let safe_since = since_iso.replace('\'', "");
    let script = format!(
        "$e = Get-WinEvent -FilterHashtable @{{LogName='System'; Id=41; ProviderName='Microsoft-Windows-Kernel-Power'; StartTime=[datetime]'{safe_since}'}} -MaxEvents 1 -ErrorAction SilentlyContinue
if ($e) {{
  $x = [xml]$e.ToXml(); $d = @{{}}; $x.Event.EventData.Data | % {{ $d[$_.Name] = $_.'#text' }}
  $b = Get-WinEvent -FilterHashtable @{{LogName='System'; Id=12; ProviderName='Microsoft-Windows-Kernel-General'; EndTime=$e.TimeCreated}} -MaxEvents 1 -ErrorAction SilentlyContinue
  $p = if ($b) {{ Get-WinEvent -FilterHashtable @{{LogName='System'; EndTime=$b.TimeCreated.AddSeconds(-1)}} -MaxEvents 1 -ErrorAction SilentlyContinue }}
  @{{ t = $e.TimeCreated.ToUniversalTime().ToString('o'); code = [int64]$d.BugcheckCode; p1 = $d.BugcheckParameter1; power = $d.PowerButtonTimestamp; down = $(if ($p) {{ $p.TimeCreated.ToUniversalTime().ToString('o') }} else {{ $null }}) }} | ConvertTo-Json -Compress
}}
$b = (Get-CimInstance Win32_OperatingSystem).LastBootUpTime; Write-Output ('BOOT ' + $b.ToUniversalTime().ToString('o'))
if (-not $e) {{
  $u = Get-WinEvent -FilterHashtable @{{LogName='System'; Id=1074; ProviderName='User32'; StartTime=[datetime]'{safe_since}'}} -MaxEvents 5 -ErrorAction SilentlyContinue | ? {{ $_.TimeCreated -lt $b -and $_.UserId -and $_.UserId.Value -eq 'S-1-5-18' }} | Select-Object -First 1
  if ($u) {{ @{{ t = $u.TimeCreated.ToUniversalTime().ToString('o'); code = 0; update = $true; by = [IO.Path]::GetFileName(($u.Properties[0].Value -split ' ')[0]); down = $u.TimeCreated.ToUniversalTime().ToString('o') }} | ConvertTo-Json -Compress }}
}}"
    );

    let mut cmd = Command::new("powershell.exe");
    cmd.args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(0x0800_0000);

    let Ok(mut child) = cmd.spawn() else {
        return (None, None);
    };
    let Some(mut stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        return (None, None);
    };
    const MAX_OUT: usize = 8 * 1024 * 1024;
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let mut chunk = [0u8; 8192];
        loop {
            match stdout.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let room = MAX_OUT.saturating_sub(buf.len());
                    if room == 0 {
                        break;
                    }
                    buf.extend_from_slice(&chunk[..n.min(room)]);
                }
            }
        }
        buf
    });
    let deadline = Instant::now() + Duration::from_secs(60);
    let ok = loop {
        match child.try_wait() {
            Ok(Some(status)) => break status.success(),
            Ok(None) if Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(50));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    let bytes = reader.join().unwrap_or_default();
    if !ok {
        return (None, None);
    }
    parse_ps_output(&String::from_utf8_lossy(&bytes))
}

#[cfg(not(windows))]
#[allow(dead_code)]
pub(crate) fn last_unclean_boot(_since_iso: &str) -> (Option<Value>, Option<i64>) {
    (None, None)
}

#[allow(dead_code)]
pub(crate) fn scan_claude_transcripts(
    claude_dir: &Path,
    before_ms: i64,
    floor_ms: i64,
) -> TranscriptScan {
    let root = claude_dir.join("projects");
    let Ok(project_dirs) = fs::read_dir(&root) else {
        return TranscriptScan {
            sessions: Vec::new(),
            last_act: 0,
        };
    };

    let mut cand = Vec::new();
    let mut last_act: i64 = 0;

    for proj in project_dirs.flatten() {
        let Ok(files) = fs::read_dir(proj.path()) else {
            continue;
        };
        for entry in files.flatten() {
            let path = entry.path();
            let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            if !name.ends_with(".jsonl") {
                continue;
            }
            let Ok(meta) = fs::metadata(&path) else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            let Ok(modified) = meta.modified() else {
                continue;
            };
            let Ok(dur) = modified.duration_since(UNIX_EPOCH) else {
                continue;
            };
            let mtime_ms = i64::try_from(dur.as_millis()).unwrap_or(i64::MAX);
            if mtime_ms > before_ms {
                continue;
            }
            last_act = last_act.max(mtime_ms);
            let file_name = name.to_string();
            cand.push((path, file_name, meta.len(), mtime_ms));
        }
    }

    let cutoff = last_act.max(floor_ms).saturating_sub(3 * 3_600_000);
    let mut sessions = Vec::new();

    for (path, fname, file_len, mtime_ms) in cand {
        if mtime_ms < cutoff {
            continue;
        }
        let mut last: Option<Value> = None;
        let mut cwd: Option<String> = None;
        let mut entrypoint: Option<String> = None;
        let mut title = String::new();

        for tail_size in [1024u64 * 1024, 8 * 1024 * 1024] {
            let len = file_len.min(tail_size);
            let Ok(mut file) = File::open(&path) else {
                break;
            };
            if file.seek(SeekFrom::Start(file_len - len)).is_err() {
                break;
            }
            let mut buf = vec![0u8; len as usize];
            if file.read_exact(&mut buf).is_err() {
                break;
            }
            let text = String::from_utf8_lossy(&buf);
            let skip_first = len < file_len;
            for line in text.split('\n').skip(usize::from(skip_first)) {
                let Ok(j) = serde_json::from_str::<Value>(line) else {
                    continue;
                };
                if j["type"] == "summary" {
                    if let Some(s) = j["summary"].as_str().filter(|s| !s.is_empty()) {
                        title = s.to_string();
                    }
                }
                let ty = j["type"].as_str().unwrap_or("");
                if (ty != "user" && ty != "assistant") || j["isSidechain"] == true {
                    continue;
                }
                if let Some(c) = j["cwd"].as_str().filter(|s| !s.is_empty()) {
                    cwd = Some(c.to_string());
                }
                if let Some(e) = j["entrypoint"].as_str().filter(|s| !s.is_empty()) {
                    entrypoint = Some(e.to_string());
                }
                if ty == "user" && title.is_empty() {
                    if let Some(content) = j["message"]["content"].as_str() {
                        if let Some(first) = content.lines().next() {
                            title = first.to_string();
                        }
                    }
                }
                last = Some(j);
            }
            if last.is_some() || len == file_len {
                break;
            }
        }

        let Some(last_ev) = last else {
            continue;
        };
        let is_user = last_ev["type"] == "user";
        let has_tool_use = last_ev["message"]["content"]
            .as_array()
            .is_some_and(|arr| arr.iter().any(|x| x["type"] == "tool_use"));
        let midturn = is_user || has_tool_use;
        let t = last_ev["timestamp"]
            .as_str()
            .and_then(parse_iso_ms)
            .unwrap_or(0);
        let id = fname
            .strip_suffix(".jsonl")
            .unwrap_or(&fname)
            .to_string();
        sessions.push(TranscriptSession {
            id,
            t,
            midturn,
            after: 0,
            cwd,
            entry: entrypoint,
            title: title.chars().take(50).collect(),
        });
    }

    TranscriptScan { sessions, last_act }
}

#[allow(dead_code)]
pub(crate) fn lost_local_gpu_tickets(gpu_file: &Path, crash_t: i64) -> Vec<LostGpuTicket> {
    let Ok(raw) = fs::read_to_string(gpu_file) else {
        return Vec::new();
    };
    let Ok(parsed) = serde_json::from_str::<Value>(&raw) else {
        return Vec::new();
    };
    let Some(tickets) = parsed["tickets"].as_array() else {
        return Vec::new();
    };
    let mut lost = Vec::new();
    for t in tickets {
        let target = t["gpu"]
            .as_str()
            .filter(|s| !s.is_empty())
            .or_else(|| t["asked"].as_str())
            .unwrap_or("");
        if !target.starts_with("local") {
            continue;
        }
        let Some(created_at) = t["createdAt"]
            .as_i64()
            .or_else(|| t["createdAt"].as_f64().map(|f| f as i64))
        else {
            continue;
        };
        if created_at >= crash_t {
            continue;
        }
        let ended_at = t["endedAt"]
            .as_i64()
            .or_else(|| t["endedAt"].as_f64().map(|f| f as i64));
        if ended_at.is_some_and(|e| e != 0 && e <= crash_t) {
            continue;
        }
        lost.push(LostGpuTicket {
            label: t["label"].as_str().unwrap_or("").to_string(),
            requester_title: t["requester"]["title"].as_str().unwrap_or("").to_string(),
        });
    }
    lost
}

#[allow(dead_code)]
pub(crate) fn format_crash_report(
    crash: &CrashInfo,
    crash_t: i64,
    restored: usize,
    resumed: &[TranscriptSession],
    other: &[TranscriptSession],
    lost: &[LostGpuTicket],
    free_c_gb: Option<f64>,
) -> String {
    let header_kind = if crash.ev["update"] == true {
        "PC 자동 재시작 감지"
    } else {
        "PC 비정상 종료 감지"
    };
    let when = format_mm_dd_hh_mm(crash_t);
    let boot = format_mm_dd_hh_mm(crash.boot_t);
    let mut lines = vec![
        format!("⚠️ <b>{header_kind}</b> · {}", crash.kind),
        format!("꺼진 시각 ≈ {when}, 재부팅 {boot}"),
    ];
    if restored > 0 {
        lines.push(format!(
            "대시보드 터미널 {restored}개 복원 (작업 중이던 세션엔 중단 안내 전송)"
        ));
    }
    if !resumed.is_empty() {
        lines.push(format!(
            "\n자동 재개한 세션 {}개 (중단 안내 전송):",
            resumed.len()
        ));
        for s in resumed {
            let label = if !s.title.is_empty() {
                s.title.clone()
            } else {
                s.id.chars().take(8).collect()
            };
            lines.push(format!("• {label}"));
        }
    }
    if !other.is_empty() {
        lines.push("\n확인 필요 (자동 재개 안 함: 데스크톱 앱·-p 실행·폴더 없음):".to_string());
        for s in other.iter().take(10) {
            let label = if !s.title.is_empty() {
                s.title.clone()
            } else {
                s.id.chars().take(8).collect()
            };
            let entry = s.entry.as_deref().filter(|e| !e.is_empty()).unwrap_or("?");
            lines.push(format!("• {label} [{entry}]"));
        }
    }
    if !lost.is_empty() {
        lines.push(format!("\n중단된 로컬 GPU 작업 {}개:", lost.len()));
        for t in lost {
            lines.push(format!("• {} ({})", t.label, t.requester_title));
        }
    }
    if restored == 0 && resumed.is_empty() && other.is_empty() && lost.is_empty() {
        lines.push("진행 중이던 세션·GPU 작업 없음".to_string());
    }
    if let Some(gb) = free_c_gb {
        let warn = if gb < 40.0 { " ⚠️ 부족" } else { "" };
        lines.push(format!("\nC: 여유 {gb:.0} GB{warn}"));
    }
    if crash.code != 0 {
        lines.push("덤프: C:\\Windows\\Minidump (원인 분석은 세션에 요청)".to_string());
    }
    lines.join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bugcheck_covers_all_twelve_codes() {
        assert_eq!(BUGCHECK.len(), 12);
        assert_eq!(bugcheck_name(0x0A), Some("IRQL_NOT_LESS_OR_EQUAL"));
        assert_eq!(bugcheck_name(0x1A), Some("MEMORY_MANAGEMENT"));
        assert_eq!(bugcheck_name(0x1E), Some("KMODE_EXCEPTION_NOT_HANDLED"));
        assert_eq!(bugcheck_name(0x3B), Some("SYSTEM_SERVICE_EXCEPTION"));
        assert_eq!(bugcheck_name(0x50), Some("PAGE_FAULT_IN_NONPAGED_AREA"));
        assert_eq!(bugcheck_name(0x7E), Some("SYSTEM_THREAD_EXCEPTION_NOT_HANDLED"));
        assert_eq!(bugcheck_name(0xD1), Some("DRIVER_IRQL_NOT_LESS_OR_EQUAL"));
        assert_eq!(bugcheck_name(0xEF), Some("CRITICAL_PROCESS_DIED"));
        assert_eq!(bugcheck_name(0x116), Some("VIDEO_TDR_FAILURE"));
        assert_eq!(bugcheck_name(0x124), Some("WHEA_UNCORRECTABLE_ERROR"));
        assert_eq!(bugcheck_name(0x133), Some("DPC_WATCHDOG_VIOLATION"));
        assert_eq!(bugcheck_name(0x139), Some("KERNEL_SECURITY_CHECK_FAILURE"));
        assert_eq!(bugcheck_name(0x999), None);
    }

    #[test]
    fn detect_unclean_boot_handles_first_run_kp41_and_update() {
        let dir = tempfile::tempdir().unwrap();
        let state = dir.path().join("crash-state.json");

        let kp41 = r#"{"t":"2026-12-29T10:00:00.000Z","code":292,"down":"2026-12-29T09:58:00.000Z"}
BOOT 2026-12-29T10:00:10.000Z"#;

        // First run marks baseline and returns None.
        assert!(detect_unclean_boot(&state, kp41).is_none());
        let saved: Value = serde_json::from_str(&fs::read_to_string(&state).unwrap()).unwrap();
        assert_eq!(saved["handledAt"], "2026-12-29T10:00:00.000Z");

        // Second run detects Kernel-Power 41 with bugcheck 0x124 (292).
        let crash = detect_unclean_boot(&state, kp41).expect("expected crash info");
        assert_eq!(crash.code, 0x124);
        assert!(crash.kind.contains("블루스크린 0x124 WHEA_UNCORRECTABLE_ERROR"));
        assert_eq!(crash.boot_t, parse_iso_ms("2026-12-29T10:00:10.000Z").unwrap());
        assert_eq!(crash.down_t, parse_iso_ms("2026-12-29T09:58:00.000Z"));
        assert!(crash.note.contains("ccd gpu"));

        // Power loss (code 0).
        let power_loss = r#"{"t":"2026-12-29T11:00:00.000Z","code":0}
BOOT 2026-12-29T11:00:05.000Z"#;
        let crash0 = detect_unclean_boot(&state, power_loss).expect("expected power loss");
        assert_eq!(crash0.code, 0);
        assert!(crash0.kind.contains("비정상 종료"));

        // Windows Update restart (User32 1074 by S-1-5-18).
        let update = r#"BOOT 2026-12-29T12:00:05.000Z
{"t":"2026-12-29T11:59:30.000Z","code":0,"update":true,"by":"MoUsoCoreWorker.exe","down":"2026-12-29T11:59:30.000Z"}"#;
        let crash_u = detect_unclean_boot(&state, update).expect("expected update restart");
        assert_eq!(crash_u.ev["update"], true);
        assert!(crash_u.kind.contains("Windows 자동 재시작(MoUsoCoreWorker.exe)"));
    }

    #[test]
    fn detect_unclean_boot_no_event_writes_initial_baseline() {
        let dir = tempfile::tempdir().unwrap();
        let state = dir.path().join("crash-state.json");
        assert!(detect_unclean_boot(&state, "BOOT 2026-12-29T12:00:00.000Z").is_none());
        let saved: Value = serde_json::from_str(&fs::read_to_string(&state).unwrap()).unwrap();
        assert!(saved["handledAt"].as_str().is_some_and(|s| !s.is_empty()));
    }

    #[test]
    fn scan_claude_transcripts_detects_midturn_and_ignores_sidechain() {
        let dir = tempfile::tempdir().unwrap();
        let proj = dir.path().join("projects").join("demo");
        fs::create_dir_all(&proj).unwrap();

        // Mid-turn: ends with user message.
        let s1 = proj.join("session-user.jsonl");
        fs::write(
            &s1,
            [
                r#"{"type":"user","cwd":"D:\\work","entrypoint":"cli","timestamp":"2026-12-29T09:50:00Z","message":{"content":"첫 질문\n상세"}}"#,
                r#"{"type":"assistant","isSidechain":true,"timestamp":"2026-12-29T09:51:00Z","message":{"content":[{"type":"text","text":"sidechain ignored"}]}}"#,
            ]
            .join("\n"),
        )
        .unwrap();

        // Mid-turn: ends with assistant tool_use.
        let s2 = proj.join("session-tool.jsonl");
        fs::write(
            &s2,
            [
                r#"{"type":"summary","summary":"툴 실행 중 세션"}"#,
                r#"{"type":"assistant","cwd":"D:\\work2","entrypoint":"cli","timestamp":"2026-12-29T09:55:00Z","message":{"content":[{"type":"tool_use","name":"Bash"}]}}"#,
            ]
            .join("\n"),
        )
        .unwrap();

        // Completed: ends with assistant plain text.
        let s3 = proj.join("session-done.jsonl");
        fs::write(
            &s3,
            r#"{"type":"assistant","cwd":"D:\\work3","entrypoint":"cli","timestamp":"2026-12-29T09:56:00Z","message":{"content":[{"type":"text","text":"done"}]}}"#,
        )
        .unwrap();

        let scan = scan_claude_transcripts(dir.path(), i64::MAX, 0);
        assert_eq!(scan.sessions.len(), 3);
        let find = |id: &str| scan.sessions.iter().find(|s| s.id == id).unwrap();
        assert!(find("session-user").midturn);
        assert_eq!(find("session-user").title, "첫 질문");
        assert_eq!(find("session-user").cwd.as_deref(), Some("D:\\work"));

        assert!(find("session-tool").midturn);
        assert_eq!(find("session-tool").title, "툴 실행 중 세션");

        assert!(!find("session-done").midturn);
        assert!(scan.last_act > 0);
    }

    #[test]
    fn lost_local_gpu_tickets_filters_by_local_and_crash_time() {
        let dir = tempfile::tempdir().unwrap();
        let gpu_file = dir.path().join("gpu.json");
        fs::write(
            &gpu_file,
            json!({
                "tickets": [
                    {"gpu": "local:0", "label": "train-running", "createdAt": 1000, "endedAt": null, "requester": {"title": "S1"}},
                    {"asked": "local", "label": "train-waiting", "createdAt": 1500, "endedAt": 2500, "requester": {"title": "S2"}},
                    {"gpu": "local:0", "label": "train-finished", "createdAt": 1000, "endedAt": 1800, "requester": {"title": "S3"}},
                    {"gpu": "ssh:node1", "label": "remote-job", "createdAt": 1000, "endedAt": null, "requester": {"title": "S4"}}
                ]
            })
            .to_string(),
        )
        .unwrap();

        let lost = lost_local_gpu_tickets(&gpu_file, 2000);
        assert_eq!(lost.len(), 2);
        assert_eq!(lost[0].label, "train-running");
        assert_eq!(lost[0].requester_title, "S1");
        assert_eq!(lost[1].label, "train-waiting");
        assert_eq!(lost[1].requester_title, "S2");
    }

    #[test]
    fn format_crash_report_includes_sections_and_clean_state() {
        let crash = CrashInfo {
            ev: json!({"code": 0x124, "update": false}),
            code: 0x124,
            kind: "블루스크린 0x124 WHEA_UNCORRECTABLE_ERROR".into(),
            note: "note".into(),
            boot_t: parse_iso_ms("2026-12-29T10:00:10Z").unwrap(),
            down_t: None,
        };
        let resumed = vec![TranscriptSession {
            id: "abcdef12-0000-0000-0000-000000000000".into(),
            t: 0,
            midturn: true,
            after: 0,
            cwd: Some("D:\\work".into()),
            entry: Some("cli".into()),
            title: "학습 세션".into(),
        }];
        let other = vec![TranscriptSession {
            id: "12345678-0000-0000-0000-000000000000".into(),
            t: 0,
            midturn: true,
            after: 0,
            cwd: None,
            entry: None,
            title: String::new(),
        }];
        let lost = vec![LostGpuTicket {
            label: "train-a".into(),
            requester_title: "학습".into(),
        }];
        let report = format_crash_report(&crash, crash.boot_t, 2, &resumed, &other, &lost, Some(25.4));
        assert!(report.contains("PC 비정상 종료 감지"));
        assert!(report.contains("대시보드 터미널 2개 복원"));
        assert!(report.contains("자동 재개한 세션 1개"));
        assert!(report.contains("• 학습 세션"));
        assert!(report.contains("• 12345678 [?]"));
        assert!(report.contains("중단된 로컬 GPU 작업 1개"));
        assert!(report.contains("C: 여유 25 GB ⚠️ 부족"));
        assert!(report.contains("Minidump"));

        let clean = CrashInfo {
            ev: json!({"code": 0, "update": true}),
            code: 0,
            kind: "Windows 자동 재시작(업데이트)".into(),
            note: "note".into(),
            boot_t: crash.boot_t,
            down_t: None,
        };
        let clean_report = format_crash_report(&clean, clean.boot_t, 0, &[], &[], &[], Some(120.0));
        assert!(clean_report.contains("PC 자동 재시작 감지"));
        assert!(clean_report.contains("진행 중이던 세션·GPU 작업 없음"));
        assert!(clean_report.contains("C: 여유 120 GB"));
        assert!(!clean_report.contains("부족"));
        assert!(!clean_report.contains("Minidump"));
    }
}

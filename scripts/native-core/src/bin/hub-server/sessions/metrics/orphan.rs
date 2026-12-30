use super::*;
use std::{
    io::Read,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    time::{Duration, Instant},
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MIN_AGE_MS: u64 = 120_000;
const FILETIME_UNIX_EPOCH_MS: u64 = 11_644_473_600_000;
const DRIVER_SUFFIX: &str = "\\playwright\\driver\\node.exe";
const QUERY_TIMEOUT: Duration = Duration::from_secs(7);
const REMOVE_TIMEOUT: Duration = Duration::from_secs(14);
const FORBIDDEN_CMD_KEYWORDS: [&str; 4] = ["codex", "chatgpt", "openai", "mcp"];

pub(super) struct Candidate {
    pub pid: u32,
    pub ppid: u32,
    pub born_ms: u64,
    pub ram: u64,
    pub exe_path: String,
}

pub(super) fn filetime_to_unix_ms(ticks: u64) -> u64 {
    (ticks / 10_000).saturating_sub(FILETIME_UNIX_EPOCH_MS)
}

pub(super) fn eligible(
    pid: u32,
    ppid: u32,
    born_ms: u64,
    now_ms: u64,
    exe_path: &str,
    cmdline: &str,
    all_pids: &HashSet<u32>,
    parents_with_children: &HashSet<u32>,
    claimed_pids: &HashSet<u32>,
    pids_with_connections: &HashSet<u32>,
) -> bool {
    if pid == 0
        || ppid == 0
        || born_ms == 0
        || now_ms.saturating_sub(born_ms) < MIN_AGE_MS
        || claimed_pids.contains(&pid)
        || all_pids.contains(&ppid)
        || parents_with_children.contains(&pid)
        || pids_with_connections.contains(&pid)
        || exe_path.is_empty()
        || cmdline.is_empty()
    {
        return false;
    }
    let ep_low = exe_path.replace('/', "\\").to_lowercase();
    if !ep_low.ends_with(DRIVER_SUFFIX) {
        return false;
    }
    let cmd_low = cmdline.to_lowercase();
    if FORBIDDEN_CMD_KEYWORDS.iter().any(|kw| cmd_low.contains(kw)) {
        return false;
    }
    // `ep_low` ends with ASCII `node.exe` (8 bytes), so `base_len` is a valid char boundary.
    let Some(base_len) = ep_low.len().checked_sub(8) else {
        return false;
    };
    let expected = format!("{ep_low} {}package\\cli.js run-driver", &ep_low[..base_len]);
    cmd_low.replace('"', "") == expected
}

fn topology(
    children: &HashMap<u32, Vec<u32>>,
    names: &HashMap<u32, String>,
) -> (HashSet<u32>, HashMap<u32, u32>, HashSet<u32>) {
    let all_pids: HashSet<u32> = names.keys().copied().collect();
    let mut parent_of = HashMap::new();
    let mut parents_with_children = HashSet::new();
    for (&ppid, kids) in children {
        for &cid in kids {
            parent_of.insert(cid, ppid);
            if cid != ppid && ppid > 0 {
                parents_with_children.insert(ppid);
            }
        }
    }
    (all_pids, parent_of, parents_with_children)
}

pub(super) fn candidates(
    children: &HashMap<u32, Vec<u32>>,
    names: &HashMap<u32, String>,
    claimed_pids: &HashSet<u32>,
    now_ms: u64,
) -> Vec<Candidate> {
    let (all_pids, parent_of, parents_with_children) = topology(children, names);
    let mut out = Vec::new();
    for (&pid, name) in names {
        if pid == 0 || !name.eq_ignore_ascii_case("node.exe") {
            continue;
        }
        if claimed_pids.contains(&pid) || parents_with_children.contains(&pid) {
            continue;
        }
        let Some(&ppid) = parent_of.get(&pid) else {
            continue;
        };
        if ppid == 0 || all_pids.contains(&ppid) {
            continue;
        }
        let Some(reading) = windows::sample(pid) else {
            continue;
        };
        let born_ms = filetime_to_unix_ms(reading.born);
        if born_ms == 0 || now_ms.saturating_sub(born_ms) < MIN_AGE_MS {
            continue;
        }
        let Some(exe_path) = windows::image(pid) else {
            continue;
        };
        if !exe_path.replace('/', "\\").to_lowercase().ends_with(DRIVER_SUFFIX) {
            continue;
        }
        out.push(Candidate {
            pid,
            ppid,
            born_ms,
            ram: reading.ram,
            exe_path,
        });
    }
    out
}

pub(super) fn inspect(
    candidates: Vec<Candidate>,
    children: &HashMap<u32, Vec<u32>>,
    names: &HashMap<u32, String>,
    claimed_pids: &HashSet<u32>,
    pids_with_connections: &HashSet<u32>,
    now_ms: u64,
) -> Vec<V> {
    let filtered: Vec<Candidate> = candidates
        .into_iter()
        .filter(|c| !pids_with_connections.contains(&c.pid))
        .collect();
    if filtered.is_empty() {
        return Vec::new();
    }
    let filter = build_pid_filter(&filtered.iter().map(|c| c.pid).collect::<Vec<_>>());
    let script = format!(
        "$ErrorActionPreference='SilentlyContinue'; \
         [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); \
         @(Get-CimInstance Win32_Process -Filter \"{filter}\" | ForEach-Object {{ \
           [pscustomobject]@{{ p=[int]$_.ProcessId; cmd=[string]$_.CommandLine }} \
         }}) | ConvertTo-Json -Compress"
    );
    let Some(stdout) = run_powershell(&script, QUERY_TIMEOUT) else {
        return Vec::new();
    };
    let cmdlines = parse_cmdlines(&stdout);
    let (all_pids, _, parents_with_children) = topology(children, names);
    let mut rows = Vec::new();
    for c in filtered {
        let Some(cmd) = cmdlines.get(&c.pid) else {
            continue;
        };
        if eligible(
            c.pid,
            c.ppid,
            c.born_ms,
            now_ms,
            &c.exe_path,
            cmd,
            &all_pids,
            &parents_with_children,
            claimed_pids,
            pids_with_connections,
        ) {
            rows.push(json!({"pid": c.pid, "born": c.born_ms, "bytes": c.ram}));
        }
    }
    rows
}

fn build_pid_filter(pids: &[u32]) -> String {
    pids.iter()
        .map(|p| format!("ProcessId={p}"))
        .collect::<Vec<_>>()
        .join(" OR ")
}

fn parse_cmdlines(raw: &str) -> HashMap<u32, String> {
    let mut map = HashMap::new();
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return map;
    }
    let Ok(parsed) = serde_json::from_str::<V>(trimmed) else {
        return map;
    };
    let items: Vec<&V> = if let Some(arr) = parsed.as_array() {
        arr.iter().collect()
    } else if parsed.is_object() {
        vec![&parsed]
    } else {
        return map;
    };
    for item in items {
        let Some(pid) = item["p"].as_u64().and_then(|v| u32::try_from(v).ok()) else {
            continue;
        };
        if pid == 0 {
            continue;
        }
        if let Some(cmd) = item["cmd"].as_str() {
            map.insert(pid, cmd.to_owned());
        }
    }
    map
}

fn powershell_path() -> Option<PathBuf> {
    let system = std::env::var_os("SystemRoot")?;
    Some(Path::new(&system).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
}

fn run_powershell(script: &str, timeout: Duration) -> Option<String> {
    let ps = powershell_path()?;
    let mut child = Command::new(ps)
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut buf = Vec::new();
        let _ = stdout.read_to_end(&mut buf);
        buf
    });
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let bytes = reader.join().ok()?;
                if !status.success() {
                    return None;
                }
                return Some(String::from_utf8_lossy(&bytes).into_owned());
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    return None;
                }
                std::thread::sleep(Duration::from_millis(25));
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
}

pub(super) fn remove(pid: u32, born: u64) -> bool {
    if pid == 0 || born == 0 {
        return false;
    }
    // Pin the original process handle. The caller never supplies executable names or commands.
    let script = format!(
        r#"$ErrorActionPreference='Stop'
$p=Get-Process -Id {pid}
$null=$p.Handle
if ($p.SessionId -ne (Get-Process -Id $PID).SessionId -or $p.MainWindowHandle -ne 0) {{exit}}
if ([DateTimeOffset]::new($p.StartTime).ToUnixTimeMilliseconds() -ne {born}) {{exit}}
$cpu=$p.TotalProcessorTime
$tcp=Get-NetTCPConnection
$udp=Get-NetUDPEndpoint
if ($tcp.OwningProcess -contains $p.Id -or $udp.OwningProcess -contains $p.Id) {{exit}}
$all=Get-CimInstance Win32_Process
$r=$all | Where-Object ProcessId -eq $p.Id
if (!$r -or !$r.ParentProcessId -or $all.ProcessId -contains $r.ParentProcessId -or $all.ParentProcessId -contains $p.Id) {{exit}}
if ((Invoke-CimMethod -InputObject $r -MethodName GetOwnerSid).Sid -ne [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) {{exit}}
if ($p.Path -notmatch '\\playwright\\driver\\node\.exe$' -or $r.CommandLine -match 'codex|chatgpt|openai|mcp') {{exit}}
$cli=Join-Path (Split-Path $p.Path) 'package\cli.js'
if ($r.CommandLine.Replace('"','') -ne "$($p.Path) $cli run-driver") {{exit}}
$p.Refresh()
if ($p.HasExited -or $p.TotalProcessorTime -ne $cpu) {{exit}}
$p.Kill()
if ($p.WaitForExit(2000)) {{'removed'}}"#
    );
    run_powershell(&script, REMOVE_TIMEOUT).is_some_and(|out| out.trim() == "removed")
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = r"C:\Users\dev\app\node_modules\playwright\driver\node.exe";
    const CMD: &str = r"C:\Users\dev\app\node_modules\playwright\driver\node.exe C:\Users\dev\app\node_modules\playwright\driver\package\cli.js run-driver";
    const BORN: u64 = 1_700_000_000_000;
    const NOW: u64 = BORN + 120_000;

    fn sets() -> (HashSet<u32>, HashSet<u32>, HashSet<u32>, HashSet<u32>) {
        (HashSet::new(), HashSet::new(), HashSet::new(), HashSet::new())
    }

    #[test]
    fn filetime_conversion_handles_epoch_known_and_underflow() {
        assert_eq!(filetime_to_unix_ms(0), 0);
        assert_eq!(filetime_to_unix_ms(FILETIME_UNIX_EPOCH_MS * 10_000), 0);
        assert_eq!(
            filetime_to_unix_ms((FILETIME_UNIX_EPOCH_MS + BORN) * 10_000 + 9_999),
            BORN
        );
    }

    #[test]
    fn eligible_accepts_valid_unquoted_quoted_mixed_case_and_forward_slashes() {
        let (all, kids, claimed, conns) = sets();
        assert!(eligible(100, 99, BORN, NOW, EXE, CMD, &all, &kids, &claimed, &conns));

        let quoted = r#""C:\Users\dev\app\node_modules\playwright\driver\node.exe" "C:\Users\dev\app\node_modules\playwright\driver\package\cli.js" run-driver"#;
        assert!(eligible(100, 99, BORN, NOW, EXE, quoted, &all, &kids, &claimed, &conns));

        let fwd_exe = "C:/Users/DEV/app/node_modules/Playwright/Driver/Node.EXE";
        let mixed_cmd = r"c:\users\dev\app\node_modules\playwright\driver\node.exe c:\users\dev\app\node_modules\playwright\driver\PACKAGE\cli.js RUN-DRIVER";
        assert!(eligible(100, 99, BORN, NOW, fwd_exe, mixed_cmd, &all, &kids, &claimed, &conns));
    }

    #[test]
    fn eligible_handles_non_ascii_paths() {
        let (all, kids, claimed, conns) = sets();
        let exe = r"C:\Users\테스트\playwright\driver\node.exe";
        let cmd = r#""C:\Users\테스트\playwright\driver\node.exe" "C:\Users\테스트\playwright\driver\package\cli.js" run-driver"#;
        assert!(eligible(100, 99, BORN, NOW, exe, cmd, &all, &kids, &claimed, &conns));
    }

    #[test]
    fn eligible_checks_ids_and_age_boundary() {
        let (all, kids, claimed, conns) = sets();
        assert!(!eligible(0, 99, BORN, NOW, EXE, CMD, &all, &kids, &claimed, &conns));
        assert!(!eligible(100, 0, BORN, NOW, EXE, CMD, &all, &kids, &claimed, &conns));
        assert!(!eligible(100, 99, 0, NOW, EXE, CMD, &all, &kids, &claimed, &conns));
        assert!(!eligible(100, 99, BORN, NOW - 1, EXE, CMD, &all, &kids, &claimed, &conns));
        assert!(!eligible(100, 99, NOW + 1, NOW, EXE, CMD, &all, &kids, &claimed, &conns));
        assert!(eligible(100, 99, BORN, NOW, EXE, CMD, &all, &kids, &claimed, &conns));
    }

    #[test]
    fn eligible_rejects_claimed_alive_parent_children_and_connections() {
        let (all, kids, claimed, conns) = sets();

        let mut claimed_hit = claimed.clone();
        claimed_hit.insert(100);
        assert!(!eligible(100, 99, BORN, NOW, EXE, CMD, &all, &kids, &claimed_hit, &conns));

        let mut all_hit = all.clone();
        all_hit.insert(99);
        assert!(!eligible(100, 99, BORN, NOW, EXE, CMD, &all_hit, &kids, &claimed, &conns));

        let mut kids_hit = kids.clone();
        kids_hit.insert(100);
        assert!(!eligible(100, 99, BORN, NOW, EXE, CMD, &all, &kids_hit, &claimed, &conns));

        let mut conns_hit = conns.clone();
        conns_hit.insert(100);
        assert!(!eligible(100, 99, BORN, NOW, EXE, CMD, &all, &kids, &claimed, &conns_hit));
    }

    #[test]
    fn eligible_rejects_bad_exe_path_and_cmdlines() {
        let (all, kids, claimed, conns) = sets();
        assert!(!eligible(100, 99, BORN, NOW, "", CMD, &all, &kids, &claimed, &conns));
        assert!(!eligible(100, 99, BORN, NOW, EXE, "", &all, &kids, &claimed, &conns));

        let bad_exe = r"C:\Program Files\nodejs\node.exe";
        let bad_cmd = r"C:\Program Files\nodejs\node.exe C:\Program Files\nodejs\package\cli.js run-driver";
        assert!(!eligible(100, 99, BORN, NOW, bad_exe, bad_cmd, &all, &kids, &claimed, &conns));

        assert!(!eligible(100, 99, BORN, NOW, EXE, &format!("{CMD} --extra"), &all, &kids, &claimed, &conns));
        let wrong_cli = r"C:\Users\dev\app\node_modules\playwright\driver\node.exe C:\tmp\cli.js run-driver";
        assert!(!eligible(100, 99, BORN, NOW, EXE, wrong_cli, &all, &kids, &claimed, &conns));
    }

    #[test]
    fn eligible_rejects_forbidden_keywords() {
        let (all, kids, claimed, conns) = sets();
        for kw in ["codex", "ChatGPT", "OPENAI", "mcp"] {
            let exe = format!(r"C:\Users\{kw}\playwright\driver\node.exe");
            let cmd = format!(
                r"C:\Users\{kw}\playwright\driver\node.exe C:\Users\{kw}\playwright\driver\package\cli.js run-driver"
            );
            assert!(
                !eligible(100, 99, BORN, NOW, &exe, &cmd, &all, &kids, &claimed, &conns),
                "keyword {kw} must be rejected"
            );
        }
    }

    #[test]
    fn filter_and_cmdline_parser_handle_single_array_and_invalid_json() {
        assert_eq!(build_pid_filter(&[10, 20]), "ProcessId=10 OR ProcessId=20");
        assert!(parse_cmdlines("").is_empty());
        assert!(parse_cmdlines("not json").is_empty());

        let single = parse_cmdlines(r#"{"p":42,"cmd":"hello"}"#);
        assert_eq!(single.get(&42).map(String::as_str), Some("hello"));

        let many = parse_cmdlines(r#"[{"p":1,"cmd":"a"},{"p":0,"cmd":"skip"},{"p":2,"cmd":"b"}]"#);
        assert_eq!(many.len(), 2);
        assert_eq!(many.get(&1).map(String::as_str), Some("a"));
        assert_eq!(many.get(&2).map(String::as_str), Some("b"));
    }
}

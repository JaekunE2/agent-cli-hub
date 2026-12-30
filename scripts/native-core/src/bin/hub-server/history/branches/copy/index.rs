use chrono::{SecondsFormat, Utc};
use rusqlite::{Connection, OpenFlags, params_from_iter, types::Value as SqlValue};
use serde_json::json;
use std::{
    collections::HashSet,
    env,
    fs::{self, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    time::Duration,
};

fn truncate(s: &str, max_chars: usize) -> String {
    s.chars().take(max_chars).collect()
}

fn is_state_db(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower
        .strip_prefix("state_")
        .and_then(|s| s.strip_suffix(".sqlite"))
        .is_some_and(|digits| !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()))
}

fn sessions_is_link(codex_home: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(codex_home.join("sessions")) else {
        return false;
    };
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        return meta.file_attributes() & 0x0400 != 0;
    }
    #[cfg(not(windows))]
    false
}

fn find_state_db(codex_home: &Path) -> Option<PathBuf> {
    let mut candidates = vec![codex_home.to_path_buf()];
    if let Some(main_codex) = env::var_os("USERPROFILE")
        .or_else(|| env::var_os("HOME"))
        .map(|h| PathBuf::from(h).join(".codex"))
    {
        let norm = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
        if norm(codex_home) != norm(&main_codex) && sessions_is_link(codex_home) {
            candidates.push(main_codex);
        }
    }
    for dir in candidates {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut files: Vec<String> = entries
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|name| is_state_db(name))
            .collect();
        files.sort();
        if let Some(last) = files.pop() {
            return Some(dir.join(last));
        }
    }
    None
}

fn register_sqlite(
    codex_home: &Path,
    session_id: &str,
    rollout_path: &Path,
    cwd: &str,
    title: &str,
    first_user_msg: &str,
    now_sec: i64,
    now_ms: i64,
) {
    let Some(db_path) = find_state_db(codex_home) else {
        return;
    };
    let Ok(db) = Connection::open_with_flags(&db_path, OpenFlags::SQLITE_OPEN_READ_WRITE) else {
        return;
    };
    let _ = db.busy_timeout(Duration::from_millis(1500));
    let Ok(mut stmt) = db.prepare("PRAGMA table_info(threads)") else {
        return;
    };
    let Ok(rows) = stmt.query_map([], |row| row.get::<_, String>(1)) else {
        return;
    };
    let cols: HashSet<String> = rows.flatten().collect();
    drop(stmt);
    if !cols.contains("id") || !cols.contains("rollout_path") {
        return;
    }

    let row_title = if !title.is_empty() {
        title
    } else if !first_user_msg.is_empty() {
        first_user_msg
    } else {
        "Migrated session"
    };
    let preview = if !first_user_msg.is_empty() {
        first_user_msg
    } else {
        title
    };

    let fields: [(&str, SqlValue); 24] = [
        ("id", SqlValue::Text(session_id.to_owned())),
        ("rollout_path", SqlValue::Text(rollout_path.to_string_lossy().into_owned())),
        ("created_at", SqlValue::Integer(now_sec)),
        ("updated_at", SqlValue::Integer(now_sec)),
        ("source", SqlValue::Text("cli".to_owned())),
        ("model_provider", SqlValue::Text("openai".to_owned())),
        ("cwd", SqlValue::Text(cwd.to_owned())),
        ("title", SqlValue::Text(truncate(row_title, 120))),
        ("sandbox_policy", SqlValue::Text(r#"{"type":"danger-full-access"}"#.to_owned())),
        ("approval_mode", SqlValue::Text("never".to_owned())),
        ("tokens_used", SqlValue::Integer(0)),
        ("has_user_event", SqlValue::Integer(1)),
        ("archived", SqlValue::Integer(0)),
        ("cli_version", SqlValue::Text("0.169.0".to_owned())),
        ("first_user_message", SqlValue::Text(truncate(first_user_msg, 500))),
        ("memory_mode", SqlValue::Text("enabled".to_owned())),
        ("created_at_ms", SqlValue::Integer(now_ms)),
        ("updated_at_ms", SqlValue::Integer(now_ms)),
        ("thread_source", SqlValue::Text("user".to_owned())),
        ("preview", SqlValue::Text(truncate(preview, 200))),
        ("recency_at", SqlValue::Integer(now_sec)),
        ("recency_at_ms", SqlValue::Integer(now_ms)),
        ("history_mode", SqlValue::Text("legacy".to_owned())),
        ("originator", SqlValue::Text("codex-tui".to_owned())),
    ];

    let mut names = Vec::new();
    let mut values = Vec::new();
    for (name, value) in fields {
        if cols.contains(name) {
            names.push(name);
            values.push(value);
        }
    }
    let placeholders = vec!["?"; names.len()].join(", ");
    let sql = format!(
        "INSERT OR REPLACE INTO threads ({}) VALUES ({})",
        names.join(", "),
        placeholders
    );
    let _ = db.execute(&sql, params_from_iter(values));
}

fn append_session_index(codex_home: &Path, session_id: &str, title: &str, now_iso: &str) {
    if title.is_empty() {
        return;
    }
    let Ok(mut file) = OpenOptions::new()
        .create(true)
        .append(true)
        .open(codex_home.join("session_index.jsonl"))
    else {
        return;
    };
    let line = json!({
        "id": session_id,
        "thread_name": title,
        "updated_at": now_iso,
    });
    let _ = writeln!(file, "{line}");
}

pub(super) fn register(
    codex_home: &Path,
    session_id: &str,
    rollout_path: &Path,
    cwd: &str,
    title: &str,
    first_user_msg: &str,
) {
    let now = Utc::now();
    let now_sec = now.timestamp();
    let now_ms = now.timestamp_millis();
    let now_iso = now.to_rfc3339_opts(SecondsFormat::Millis, true);
    register_sqlite(
        codex_home,
        session_id,
        rollout_path,
        cwd,
        title,
        first_user_msg,
        now_sec,
        now_ms,
    );
    append_session_index(codex_home, session_id, title, &now_iso);
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;
    use tempfile::tempdir;

    #[test]
    fn registers_thread_subset_and_appends_session_index() {
        let dir = tempdir().unwrap();
        let db1 = dir.path().join("state_1.sqlite");
        let db2 = dir.path().join("state_2.sqlite");
        let schema = "CREATE TABLE threads (id TEXT PRIMARY KEY, rollout_path TEXT NOT NULL, cwd TEXT, title TEXT, created_at INTEGER, updated_at INTEGER, first_user_message TEXT)";
        Connection::open(&db1).unwrap().execute_batch(schema).unwrap();
        Connection::open(&db2).unwrap().execute_batch(schema).unwrap();

        let rollout = dir.path().join("sessions/2026/12/29/rollout-child.jsonl");
        register(
            dir.path(),
            "child-123",
            &rollout,
            "/work/repo",
            "(분기) demo",
            "hello codex",
        );

        let c1 = Connection::open(&db1).unwrap();
        let n1: i64 = c1.query_row("SELECT COUNT(*) FROM threads", [], |r| r.get(0)).unwrap();
        assert_eq!(n1, 0);

        let c2 = Connection::open(&db2).unwrap();
        let row: (String, String, String, String, i64, i64, String) = c2
            .query_row(
                "SELECT id, rollout_path, cwd, title, created_at, updated_at, first_user_message FROM threads WHERE id = ?1",
                ["child-123"],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?)),
            )
            .unwrap();
        assert_eq!(row.0, "child-123");
        assert_eq!(row.1, rollout.to_string_lossy());
        assert_eq!(row.2, "/work/repo");
        assert_eq!(row.3, "(분기) demo");
        assert!(row.4 > 0 && row.5 == row.4);
        assert_eq!(row.6, "hello codex");

        let index_raw = fs::read_to_string(dir.path().join("session_index.jsonl")).unwrap();
        let lines: Vec<&str> = index_raw.lines().collect();
        assert_eq!(lines.len(), 1);
        let parsed: Value = serde_json::from_str(lines[0]).unwrap();
        assert_eq!(parsed["id"], "child-123");
        assert_eq!(parsed["thread_name"], "(분기) demo");
        assert!(parsed["updated_at"].as_str().is_some_and(|s| !s.is_empty()));
    }

    #[test]
    fn skips_missing_db_and_empty_title_without_error() {
        let dir = tempdir().unwrap();
        let rollout = dir.path().join("rollout-x.jsonl");
        register(dir.path(), "id-empty", &rollout, "/tmp", "", "first");
        assert!(!dir.path().join("session_index.jsonl").exists());

        register(dir.path(), "id-titled", &rollout, "/tmp", "My Title", "first");
        let index_raw = fs::read_to_string(dir.path().join("session_index.jsonl")).unwrap();
        let parsed: Value = serde_json::from_str(index_raw.trim()).unwrap();
        assert_eq!(parsed["id"], "id-titled");
        assert_eq!(parsed["thread_name"], "My Title");
    }
}

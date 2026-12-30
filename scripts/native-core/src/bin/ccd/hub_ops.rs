use super::*;
use std::collections::VecDeque;
use std::fs;
use std::path::Path;

const MAX_FILE_RESULTS: usize = 200;

pub(crate) async fn run(c: &Client, a: &Args) -> Result<()> {
    match a.pos(0) {
        "artifact" => artifact(c, a).await,
        "files" => files(a),
        "app" | "apps" => app(c, a).await,
        "schedule" | "schedules" => schedule(c, a).await,
        "calendar" => calendar(c, a).await,
        "chbook" => chbook(c, a).await,
        _ => Err("지원하지 않는 hub_ops 명령입니다.".into()),
    }
}

pub(crate) fn artifacts_route(session: &str, term: &str) -> String {
    let mut qs = Vec::new();
    if !session.is_empty() {
        qs.push(format!("session={}", encode(session)));
    }
    if !term.is_empty() {
        qs.push(format!("term={}", encode(term)));
    }
    if qs.is_empty() {
        "/api/artifacts".into()
    } else {
        format!("/api/artifacts?{}", qs.join("&"))
    }
}

pub(crate) fn app_route(id: &str, action: &str) -> String {
    let enc = encode(id);
    if action.is_empty() {
        format!("/api/apps/{enc}")
    } else {
        format!("/api/apps/{enc}/{action}")
    }
}

pub(crate) fn schedule_route(id: &str, action: &str) -> String {
    let enc = encode(id);
    if action.is_empty() {
        format!("/api/schedules/{enc}")
    } else {
        format!("/api/schedules/{enc}/{action}")
    }
}

pub(crate) fn calendar_route(sub: &str) -> Result<&'static str> {
    match sub {
        "" | "ls" => Ok("/api/calendar"),
        "add" => Ok("/api/calendar/task/add"),
        "done" => Ok("/api/calendar/task"),
        _ => Err("usage: ccd calendar ls|add|done".into()),
    }
}

pub(crate) fn chbook_route(sub: &str) -> Result<&'static str> {
    match sub {
        "" | "config" => Ok("/api/chbook/config"),
        "ping" => Ok("/api/chbook/ping"),
        "issues" => Ok("/api/chbook/issues"),
        _ => Err("usage: ccd chbook config|ping|issues".into()),
    }
}

async fn resolve_artifact_target(c: &Client, a: &Args) -> Result<(String, String)> {
    let sess_arg = a.get("session").trim();
    let o = c.get("/api/overview").await?;
    let terms = list(&o["terms"]);
    if let Some(id) = sess_arg.strip_prefix("t:") {
        let t = terms
            .iter()
            .find(|t| text(&t["id"]) == id)
            .ok_or_else(|| format!("터미널을 찾지 못했습니다: {sess_arg}"))?;
        return Ok((text(&t["sessionId"]).to_owned(), id.to_owned()));
    }
    if sess_arg.is_empty() {
        if !c.term.is_empty() {
            let sid = terms
                .iter()
                .find(|t| text(&t["id"]) == c.term)
                .map(|t| text(&t["sessionId"]).to_owned())
                .unwrap_or_default();
            return Ok((sid, c.term.clone()));
        }
        return Err("세션이 없습니다. Hub 터미널에서 실행하거나 --session <id|t:N>을 지정하세요.".into());
    }
    if let Some(sid) = super::terminal::session(&o, sess_arg) {
        let tid = terms
            .iter()
            .find(|t| text(&t["sessionId"]) == sid)
            .map(|t| text(&t["id"]).to_owned())
            .unwrap_or_default();
        return Ok((sid, tid));
    }
    Ok((sess_arg.to_owned(), String::new()))
}

async fn artifact(c: &Client, a: &Args) -> Result<()> {
    let sub = match a.pos(1) {
        "" => "ls",
        s => s,
    };
    let (sid, term) = resolve_artifact_target(c, a).await?;
    match sub {
        "ls" => {
            let r = c.get(&artifacts_route(&sid, &term)).await?;
            let items: Vec<V> = list(&r["items"])
                .iter()
                .filter(|x| a.has("all") || x["main"] == true)
                .cloned()
                .collect();
            let lines: Vec<String> = items
                .iter()
                .map(|x| {
                    let mark = if text(&x["source"]) == "pinned" { "*" } else { " " };
                    format!("{mark} {:<8} {}", text(&x["kind"]), text(&x["path"]))
                })
                .collect();
            let summary = if lines.is_empty() {
                "(none)".into()
            } else {
                lines.join("\n")
            };
            output(a, &V::Array(items), &summary);
            Ok(())
        }
        "add" => {
            let file = a.words.get(2..).map(|s| s.join(" ")).unwrap_or_default();
            if file.trim().is_empty() {
                return Err("usage: ccd artifact add <path> [--title T] [--session S]".into());
            }
            let abs = std::path::absolute(Path::new(&file))
                .map_err(|_| "파일 경로를 확인하세요.")?;
            let abs_str = abs.to_string_lossy().into_owned();
            let mut body = json!({ "session": sid, "path": abs_str });
            if !term.is_empty() {
                body["term"] = json!(term);
            }
            let title = a.get("title").trim();
            if !title.is_empty() {
                body["title"] = json!(title);
            }
            let r = c.post("/api/artifacts/add", body).await?;
            let shown = if text(&r["path"]).is_empty() {
                abs_str
            } else {
                text(&r["path"]).to_owned()
            };
            output(a, &r, &format!("pinned: {shown}"));
            Ok(())
        }
        "hide" => {
            let paths = a.words.get(2..).unwrap_or(&[]);
            if paths.is_empty() {
                return Err("usage: ccd artifact hide <path> [<path> ...] [--session S]".into());
            }
            let mut results = Vec::new();
            let mut lines = Vec::new();
            for raw in paths {
                let abs = std::path::absolute(Path::new(raw))
                    .map_err(|_| "파일 경로를 확인하세요.")?;
                let abs_str = abs.to_string_lossy().into_owned();
                let mut body = json!({ "session": sid, "path": abs_str });
                if !term.is_empty() {
                    body["term"] = json!(term);
                }
                let r = c.post("/api/artifacts/hide", body).await?;
                lines.push(format!("hidden: {abs_str}"));
                results.push(r);
            }
            output(a, &V::Array(results), &lines.join("\n"));
            Ok(())
        }
        _ => Err("usage: ccd artifact ls [--all] | add <path> [--title T] | hide <path...>".into()),
    }
}

fn files(a: &Args) -> Result<()> {
    if a.pos(1) != "find" {
        return Err("usage: ccd files find [name] [--cwd DIR] [--json]".into());
    }
    let query = a.words.get(2..).map(|s| s.join(" ")).unwrap_or_default();
    let root = a.cwd()?;
    let found = find_files(&root, &query, MAX_FILE_RESULTS)?;
    let v = json!({
        "ok": true,
        "cwd": root.to_string_lossy(),
        "files": found,
    });
    let summary = if found.is_empty() {
        "(none)".into()
    } else {
        found.join("\n")
    };
    output(a, &v, &summary);
    Ok(())
}

pub(crate) fn find_files(root: &Path, query: &str, max_results: usize) -> Result<Vec<String>> {
    if !root.is_dir() {
        return Err(format!("폴더를 찾을 수 없습니다: {}", root.display()));
    }
    let needle = query.trim().to_ascii_lowercase();
    let mut results = Vec::new();
    let mut queue = VecDeque::new();
    queue.push_back(root.to_path_buf());

    while let Some(dir) = queue.pop_front() {
        if results.len() >= max_results {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        let mut children: Vec<_> = entries.filter_map(std::result::Result::ok).collect();
        children.sort_by_key(|e| e.file_name());

        for entry in children {
            let Ok(ft) = entry.file_type() else {
                continue;
            };
            if ft.is_symlink() {
                continue;
            }
            let name = entry.file_name();
            let name_str = name.to_string_lossy();
            if ft.is_dir() {
                if matches!(name_str.as_ref(), ".git" | "node_modules" | "target") {
                    continue;
                }
                queue.push_back(entry.path());
            } else if ft.is_file() {
                let path = entry.path();
                let rel = path
                    .strip_prefix(root)
                    .unwrap_or(&path)
                    .to_string_lossy()
                    .replace('\\', "/");
                if needle.is_empty() || rel.to_ascii_lowercase().contains(&needle) {
                    results.push(rel);
                    if results.len() >= max_results {
                        break;
                    }
                }
            }
        }
    }
    Ok(results)
}

async fn app(c: &Client, a: &Args) -> Result<()> {
    let sub = match a.pos(1) {
        "" => "ls",
        s => s,
    };
    if sub == "ls" {
        let v = c.get("/api/apps").await?;
        let lines: Vec<String> = list(&v["apps"])
            .iter()
            .map(|item| {
                format!(
                    "{}  [{}]  {}  ({})",
                    text(&item["id"]),
                    text(&item["status"]),
                    text(&item["name"]),
                    text(&item["type"])
                )
            })
            .collect();
        let summary = if lines.is_empty() {
            "no apps registered".into()
        } else {
            lines.join("\n")
        };
        output(a, &v, &summary);
        return Ok(());
    }
    let id = a.pos(2);
    if id.is_empty() {
        return Err(format!("usage: ccd app {sub} <id>"));
    }
    match sub {
        "info" => {
            let v = c.get(&app_route(id, "")).await?;
            let item = if v["app"].is_object() { &v["app"] } else { &v };
            let summary = format!(
                "{}  [{}]  {}  cwd={}",
                text(&item["id"]),
                text(&item["status"]),
                text(&item["name"]),
                text(&item["cwd"])
            );
            output(a, &v, &summary);
            Ok(())
        }
        "run" => {
            let action = a.get("action").trim();
            let body = if action.is_empty() {
                json!({})
            } else {
                json!({ "actionId": action })
            };
            let v = c.post(&app_route(id, "run"), body).await?;
            let run = if v["run"].is_object() { &v["run"] } else { &v };
            let summary = format!("run {} [{}]", text(&run["runId"]), text(&run["status"]));
            output(a, &v, &summary);
            Ok(())
        }
        "cancel" => {
            let v = c.post(&app_route(id, "cancel"), json!({})).await?;
            output(a, &v, &format!("cancelled {id}"));
            Ok(())
        }
        _ => Err("usage: ccd app ls|info|run|cancel <id>".into()),
    }
}

async fn resolve_schedule(c: &Client, ref_str: &str) -> Result<V> {
    if ref_str.trim().is_empty() {
        return Err("schedule requires <id|name>".into());
    }
    let v = c.get("/api/schedules").await?;
    let items = list(&v["items"]);
    if let Some(exact) = items
        .iter()
        .find(|x| text(&x["id"]) == ref_str || text(&x["name"]) == ref_str)
    {
        return Ok(exact.clone());
    }
    let lower = ref_str.to_ascii_lowercase();
    let matches: Vec<&V> = items
        .iter()
        .filter(|x| {
            text(&x["id"]).starts_with(ref_str)
                || text(&x["name"]).to_ascii_lowercase().contains(&lower)
        })
        .collect();
    match matches.as_slice() {
        [one] => Ok((*one).clone()),
        [] => Err(format!("schedule not found: {ref_str}")),
        many => {
            let labels: Vec<String> = many
                .iter()
                .map(|x| format!("{} ({})", text(&x["id"]), text(&x["name"])))
                .collect();
            Err(format!("ambiguous schedule \"{ref_str}\": {}", labels.join(", ")))
        }
    }
}

async fn schedule(c: &Client, a: &Args) -> Result<()> {
    let sub = match a.pos(1) {
        "" => "ls",
        s => s,
    };
    if sub == "ls" {
        let v = c.get("/api/schedules").await?;
        let lines: Vec<String> = list(&v["items"])
            .iter()
            .map(|s| {
                format!(
                    "{}  [{}]  rev:{}  {}  next={}",
                    text(&s["id"]),
                    text(&s["state"]),
                    s["revision"],
                    text(&s["name"]),
                    text(&s["nextRunAt"])
                )
            })
            .collect();
        let summary = if lines.is_empty() {
            "no schedules".into()
        } else {
            lines.join("\n")
        };
        output(a, &v, &summary);
        return Ok(());
    }
    if !matches!(sub, "run" | "pause" | "resume") {
        return Err("usage: ccd schedule ls|run|pause|resume <id|name>".into());
    }
    let item = resolve_schedule(c, a.pos(2)).await?;
    let id = text(&item["id"]);
    let rev = item["revision"].clone();
    let route = schedule_route(id, sub);
    if sub == "run" {
        let req_id = unique()?;
        let v = c
            .post(&route, json!({ "revision": rev, "requestId": req_id }))
            .await?;
        let summary = format!(
            "started run {} status={}",
            text(&v["run"]["id"]),
            text(&v["run"]["status"])
        );
        output(a, &v, &summary);
    } else {
        let v = c.post(&route, json!({ "revision": rev })).await?;
        let out = if v["item"].is_object() { &v["item"] } else { &v };
        let summary = format!(
            "{sub}d {} ({}) state={}",
            text(&out["id"]),
            text(&out["name"]),
            text(&out["state"])
        );
        output(a, &v, &summary);
    }
    Ok(())
}

fn validate_date(date: &str) -> Result<()> {
    let bytes = date.as_bytes();
    let valid_shape = bytes.len() == 10
        && bytes[4] == b'-'
        && bytes[7] == b'-'
        && bytes[..4].iter().all(u8::is_ascii_digit)
        && bytes[5..7].iter().all(u8::is_ascii_digit)
        && bytes[8..10].iter().all(u8::is_ascii_digit);
    if !valid_shape {
        return Err("Enter --date as YYYY-MM-DD.".into());
    }
    Ok(())
}

async fn calendar(c: &Client, a: &Args) -> Result<()> {
    let sub = match a.pos(1) {
        "" => "ls",
        s => s,
    };
    let route = calendar_route(sub)?;
    match sub {
        "ls" => {
            let date = a.get("date").trim();
            if !date.is_empty() {
                validate_date(date)?;
            }
            let v = c.get(route).await?;
            let items: Vec<V> = list(&v["items"])
                .iter()
                .filter(|item| date.is_empty() || text(&item["date"]) == date)
                .cloned()
                .collect();
            let lines: Vec<String> = items
                .iter()
                .map(|item| {
                    [text(&item["date"]), text(&item["time"]), text(&item["title"])]
                        .into_iter()
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join("  ")
                })
                .collect();
            let summary = if lines.is_empty() {
                "(none)".into()
            } else {
                lines.join("\n")
            };
            output(a, &V::Array(items), &summary);
            Ok(())
        }
        "add" => {
            let raw_title = if !a.get("title").trim().is_empty() {
                a.get("title").trim().to_owned()
            } else {
                a.words.get(2..).map(|s| s.join(" ")).unwrap_or_default().trim().to_owned()
            };
            if raw_title.is_empty() || raw_title.contains(['\r', '\n']) {
                return Err("A single-line title is required.".into());
            }
            let date = a.need("date")?.trim();
            validate_date(date)?;
            let tags: Vec<String> = a
                .get("tags")
                .split(|ch: char| ch == ',' || ch.is_whitespace())
                .map(|s| s.trim_start_matches('#').trim())
                .filter(|s| !s.is_empty())
                .map(String::from)
                .collect();
            let v = c
                .post(route, json!({ "title": raw_title, "date": date, "tags": tags }))
                .await?;
            output(a, &v, &format!("{date}  {raw_title}"));
            Ok(())
        }
        "done" => {
            let id = if !a.pos(2).is_empty() {
                a.pos(2)
            } else {
                a.need("id")?
            };
            let v = c.post(route, json!({ "id": id, "done": true })).await?;
            output(a, &v, &format!("done: {id}"));
            Ok(())
        }
        _ => Err("usage: ccd calendar ls|add|done".into()),
    }
}

async fn chbook(c: &Client, a: &Args) -> Result<()> {
    let sub = match a.pos(1) {
        "" => "config",
        s => s,
    };
    let route = chbook_route(sub)?;
    match sub {
        "config" => {
            let v = c.get(route).await?;
            let summary = format!(
                "chbook url={} hubId={}",
                text(&v["url"]),
                text(&v["hubId"])
            );
            output(a, &v, &summary);
            Ok(())
        }
        "ping" => {
            let v = c.post(route, json!({})).await?;
            let summary = if v["ok"] == true {
                "chbook ping: ok".into()
            } else {
                format!("chbook ping: {}", text(&v["error"]))
            };
            output(a, &v, &summary);
            Ok(())
        }
        "issues" => {
            let v = c.get(route).await?;
            let rows = if v["issues"].is_array() {
                list(&v["issues"])
            } else if v["items"].is_array() {
                list(&v["items"])
            } else {
                list(&v)
            };
            let lines: Vec<String> = rows
                .iter()
                .map(|row| {
                    format!(
                        "{}  [{}]  {}",
                        text(&row["id"]),
                        text(&row["status"]),
                        text(&row["title"])
                    )
                })
                .collect();
            let summary = if lines.is_empty() {
                "(no issues)".into()
            } else {
                lines.join("\n")
            };
            output(a, &v, &summary);
            Ok(())
        }
        _ => Err("usage: ccd chbook config|ping|issues".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_builders() {
        assert_eq!(artifacts_route("", ""), "/api/artifacts");
        assert_eq!(
            artifacts_route("s-1", "3"),
            "/api/artifacts?session=s%2D1&term=3"
        );
        assert_eq!(app_route("my app", ""), "/api/apps/my%20app");
        assert_eq!(app_route("demo", "run"), "/api/apps/demo/run");
        assert_eq!(app_route("demo", "cancel"), "/api/apps/demo/cancel");
        assert_eq!(schedule_route("sch 1", "run"), "/api/schedules/sch%201/run");
        assert_eq!(schedule_route("sch1", "pause"), "/api/schedules/sch1/pause");
        assert_eq!(
            schedule_route("sch1", "resume"),
            "/api/schedules/sch1/resume"
        );
        assert_eq!(calendar_route("ls").unwrap(), "/api/calendar");
        assert_eq!(calendar_route("add").unwrap(), "/api/calendar/task/add");
        assert_eq!(calendar_route("done").unwrap(), "/api/calendar/task");
        assert_eq!(chbook_route("config").unwrap(), "/api/chbook/config");
        assert_eq!(chbook_route("ping").unwrap(), "/api/chbook/ping");
        assert_eq!(chbook_route("issues").unwrap(), "/api/chbook/issues");
    }

    #[test]
    fn files_find_skips_ignored_dirs_and_caps_results() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();

        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::create_dir_all(root.join("target/debug")).unwrap();

        fs::write(root.join("src/MainApp.rs"), "").unwrap();
        fs::write(root.join("README.md"), "").unwrap();
        fs::write(root.join(".git/mainapp.txt"), "").unwrap();
        fs::write(root.join("node_modules/pkg/mainapp.js"), "").unwrap();
        fs::write(root.join("target/debug/mainapp.exe"), "").unwrap();

        let hits = find_files(root, "mainapp", MAX_FILE_RESULTS).unwrap();
        assert_eq!(hits, vec!["src/MainApp.rs"]);

        let bulk = tempfile::tempdir().unwrap();
        for i in 0..210 {
            fs::write(bulk.path().join(format!("item_{i:03}.txt")), "").unwrap();
        }
        let capped = find_files(bulk.path(), "item_", MAX_FILE_RESULTS).unwrap();
        assert_eq!(capped.len(), 200);
    }
}

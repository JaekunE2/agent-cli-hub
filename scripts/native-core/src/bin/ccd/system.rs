use super::*;

pub(crate) async fn run(c: &Client, a: &Args) -> Result<()> {
    match a.pos(0) {
        "notice" => notice(c, a).await,
        "notices" => notices(c, a).await,
        "operator" => operator(c, a).await,
        "usage" => usage(c, a).await,
        "accounts" => accounts(c, a).await,
        "switch" => switch(c, a).await,
        "research" => research(c, a).await,
        "reload" => reload(c, a).await,
        "url" => url(a),
        _ => Err("지원하지 않는 시스템 명령입니다.".into()),
    }
}

fn id_str(v: &V) -> String {
    if let Some(s) = v.as_str() {
        s.to_owned()
    } else if let Some(n) = v.as_u64() {
        n.to_string()
    } else if let Some(n) = v.as_i64() {
        n.to_string()
    } else {
        String::new()
    }
}

fn build_notice_body(a: &Args) -> Result<V> {
    let body_text = if a.words.len() > 1 {
        a.words[1..].join(" ")
    } else {
        a.get("text").to_owned()
    };
    let trimmed = body_text.trim();
    if trimmed.is_empty() {
        return Err("usage: ccd notice \"text\" [--to all|t:1,t:2] [--board-only]".into());
    }
    Ok(json!({
        "text": trimmed,
        "to": a.or("to", "all"),
        "boardOnly": a.has("board-only"),
    }))
}

async fn notice(c: &Client, a: &Args) -> Result<()> {
    let body = build_notice_body(a)?;
    let r = c.post("/api/notice", body).await?;
    let sent: Vec<&str> = list(&r["sent"])
        .iter()
        .map(text)
        .filter(|s| !s.is_empty())
        .collect();
    let summary = if sent.is_empty() {
        "notice saved (board only)".to_owned()
    } else {
        format!("notice saved and sent to {}", sent.join(", "))
    };
    output(a, &r, &summary);
    Ok(())
}

async fn notices(c: &Client, a: &Args) -> Result<()> {
    let n = a.limit(20)?;
    let r = c.get(&format!("/api/notices?n={n}")).await?;
    let items: Vec<&str> = list(&r["notices"]).iter().map(text).collect();
    let summary = if items.is_empty() {
        "(no notices)".to_owned()
    } else {
        items.join("\n")
    };
    output(a, &r, &summary);
    Ok(())
}

fn build_operator_post(sub: &str) -> Result<Option<V>> {
    match sub {
        "" | "status" => Ok(None),
        "start" => Ok(Some(json!({}))),
        "save" | "stop" | "restart" => Ok(Some(json!({ "action": sub }))),
        _ => Err("usage: ccd operator [status|start|stop|restart|save]".into()),
    }
}

async fn operator(c: &Client, a: &Args) -> Result<()> {
    let sub = a.pos(1);
    let r = match build_operator_post(sub)? {
        None => c.get("/api/operator").await?,
        Some(body) => c.post("/api/operator", body).await?,
    };
    let tid = id_str(&r["term"]["id"]);
    let summary = match sub {
        "start" => format!("operator: t:{tid}"),
        "stop" => "operator stopped".to_owned(),
        "restart" => {
            if tid.is_empty() {
                "operator restarted".to_owned()
            } else {
                format!("operator restarted: t:{tid}")
            }
        }
        "save" => "operator config saved".to_owned(),
        _ => {
            if !tid.is_empty() {
                format!("operator running: t:{tid} ({})", text(&r["dir"]))
            } else {
                let disabled = if r["enabled"] == false {
                    " (disabled in config)"
                } else {
                    ""
                };
                format!("operator not running{disabled} — start: ccd operator start")
            }
        }
    };
    output(a, &r, &summary);
    Ok(())
}

fn usage_path(a: &Args) -> &'static str {
    if a.has("force") {
        "/api/usage?force=1"
    } else {
        "/api/usage"
    }
}

async fn usage(c: &Client, a: &Args) -> Result<()> {
    let u = c.get(usage_path(a)).await?;
    if !a.has("json") && u["available"] == false {
        let err = text(&u["error"]);
        return Err(if err.is_empty() {
            "사용량 정보를 가져올 수 없습니다.".into()
        } else {
            err.to_owned()
        });
    }
    let stale = if u["stale"] == true { " STALE" } else { "" };
    let mut out = vec![format!(
        "AI usage (from ai-usage-dashboard) @ {}{stale}",
        text(&u["generatedAt"])
    )];
    for acc in list(&u["accounts"]) {
        let plan = text(&acc["plan"]);
        let plan_tag = if plan.is_empty() {
            String::new()
        } else {
            format!(" [{plan}]")
        };
        let live_tag = if acc["live"] == true {
            " (this PC)"
        } else {
            ""
        };
        let err_tag = if acc["ok"] == false {
            format!("  ERROR {}", text(&acc["error"]))
        } else {
            String::new()
        };
        out.push(format!(
            "\n{}{plan_tag}{live_tag}{err_tag}",
            text(&acc["label"])
        ));
        for m in list(&acc["meters"]) {
            let pct = m["usedPercent"]
                .as_f64()
                .map_or_else(|| "-".to_owned(), |v| format!("{}", v.round() as i64));
            let detail = text(&m["detail"]);
            let detail_tag = if detail.is_empty() {
                String::new()
            } else {
                format!("  {detail}")
            };
            let reset = text(&m["resetsAt"]);
            let reset_tag = if reset.is_empty() {
                String::new()
            } else {
                format!("  resets {reset}")
            };
            out.push(format!(
                "  {:>3}%  {}{reset_tag}{detail_tag}",
                pct,
                text(&m["name"])
            ));
        }
        for note in list(&acc["notes"]) {
            out.push(format!("  - {}", text(note)));
        }
    }
    output(a, &u, &out.join("\n"));
    Ok(())
}

async fn accounts(c: &Client, a: &Args) -> Result<()> {
    let r = c.get("/api/usage/accounts").await?;
    let rows = if r.is_array() {
        list(&r)
    } else {
        list(&r["accounts"])
    };
    let summary = if rows.is_empty() {
        "(no accounts)".to_owned()
    } else {
        rows.iter()
            .map(|acc| {
                let id = id_str(&acc["id"]);
                let label = text(&acc["label"]);
                let email = text(&acc["email"]);
                let kind = text(&acc["type"]);
                let name = if !label.is_empty() { label } else { email };
                if kind.is_empty() {
                    format!("{id}  {name}")
                } else {
                    format!("{id}  [{kind}] {name}")
                }
            })
            .collect::<Vec<_>>()
            .join("\n")
    };
    output(a, &r, &summary);
    Ok(())
}

fn build_switch_body(a: &Args) -> Result<V> {
    let target = if !a.pos(1).is_empty() {
        a.pos(1)
    } else {
        a.get("session")
    };
    let target = target.trim();
    if target.is_empty() {
        return Err(
            "usage: ccd switch <session|t:ID> [--account auto|ID] [--model M] [--effort E]".into(),
        );
    }
    let (session_id, term_id) = if let Some(tid) = target.strip_prefix("t:") {
        if tid.is_empty() || !tid.bytes().all(|b| b.is_ascii_digit()) {
            return Err("세션 번호를 확인하세요.".into());
        }
        ("", tid)
    } else {
        (target, "")
    };
    Ok(json!({
        "sessionId": session_id,
        "termId": term_id,
        "account": a.or("account", "auto"),
        "model": a.get("model"),
        "effort": a.get("effort"),
        "cont": !a.has("no-continue"),
        "skip": !a.has("no-skip-permissions"),
        "interrupt": a.has("interrupt"),
        "force": a.has("force"),
    }))
}

async fn switch(c: &Client, a: &Args) -> Result<()> {
    let body = build_switch_body(a)?;
    let r = c.post("/api/switch", body).await?;
    let sid = text(&r["sessionId"]);
    let short_sid = if sid.len() >= 8 { &sid[..8] } else { sid };
    let tid = id_str(&r["term"]["id"]);
    let acc_label = text(&r["account"]["label"]);
    let five_h = r["account"]["fiveH"]
        .as_f64()
        .map_or_else(|| "?".to_owned(), |v| format!("{}", v.round() as i64));
    let weekly = r["account"]["weekly"]
        .as_f64()
        .map_or_else(|| "?".to_owned(), |v| format!("{}", v.round() as i64));
    let stopped = text(&r["stopped"]);
    let stopped_tag = if stopped.is_empty() {
        String::new()
    } else {
        format!("; stopped {stopped}")
    };
    let summary = format!(
        "resumed {} as t:{tid} on {acc_label} (5h {five_h}% / wk {weekly}%){stopped_tag}",
        if short_sid.is_empty() {
            "session"
        } else {
            short_sid
        }
    );
    output(a, &r, &summary);
    Ok(())
}

enum ResearchRequest {
    List,
    Detail(String),
    New(V),
    Control(V),
    Msg(V),
}

fn build_research_request(a: &Args) -> Result<ResearchRequest> {
    let sub = match a.pos(1) {
        "" => "ls",
        other => other,
    };
    let slug = a.pos(2).trim();
    match sub {
        "ls" => Ok(ResearchRequest::List),
        "new" => {
            if slug.is_empty() || a.get("direction").trim().is_empty() {
                return Err(
                    "usage: ccd research new <name> --direction \"...\" [--venue \"...\"]".into(),
                );
            }
            Ok(ResearchRequest::New(json!({
                "name": slug,
                "direction": a.get("direction"),
                "venue": a.get("venue"),
            })))
        }
        "show" | "detail" => {
            if slug.is_empty() {
                return Err("missing <slug>".into());
            }
            Ok(ResearchRequest::Detail(slug.to_owned()))
        }
        "pause" | "resume" => {
            if slug.is_empty() {
                return Err("missing <slug>".into());
            }
            Ok(ResearchRequest::Control(json!({
                "slug": slug,
                "action": sub,
            })))
        }
        "msg" => {
            if slug.is_empty() {
                return Err("missing <slug>".into());
            }
            let msg_text = a.words.get(3..).map_or_else(String::new, |w| w.join(" "));
            let msg_text = msg_text.trim();
            if msg_text.is_empty() {
                return Err("usage: ccd research msg <slug> <text>".into());
            }
            Ok(ResearchRequest::Msg(json!({
                "slug": slug,
                "text": msg_text,
            })))
        }
        _ => Err("research subcommands: ls | new | show | detail | msg | pause | resume".into()),
    }
}

async fn research(c: &Client, a: &Args) -> Result<()> {
    match build_research_request(a)? {
        ResearchRequest::List => {
            let r = c.get("/api/research").await?;
            let projects = list(&r["projects"]);
            let summary = if projects.is_empty() {
                format!("(no research projects under {})", text(&r["root"]))
            } else {
                projects
                    .iter()
                    .map(|p| {
                        let dir_label = if !p["director"]["term"].is_null() {
                            format!("t:{}", id_str(&p["director"]["term"]))
                        } else if !p["director"]["console"].is_null() {
                            format!("c:{}", id_str(&p["director"]["console"]))
                        } else {
                            "-".to_owned()
                        };
                        let wake = text(&p["wake_at"]);
                        let wake_tag = if wake.is_empty() {
                            String::new()
                        } else {
                            format!("  wake {wake}")
                        };
                        let blocked = text(&p["blocked_reason"]);
                        let blocked_tag = if blocked.is_empty() {
                            String::new()
                        } else {
                            format!("  BLOCKED: {blocked}")
                        };
                        format!(
                            "{:<28} {:<8} {:<14} {dir_label}  next: {}{wake_tag}{blocked_tag}",
                            text(&p["slug"]),
                            text(&p["status"]),
                            text(&p["phase"]),
                            text(&p["next_action"])
                        )
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            };
            output(a, &r, &summary);
        }
        ResearchRequest::New(body) => {
            let r = c.post("/api/research/new", body).await?;
            let summary = format!(
                "created {}; director t:{}",
                text(&r["dir"]),
                id_str(&r["term"]["id"])
            );
            output(a, &r, &summary);
        }
        ResearchRequest::Detail(slug) => {
            let r = c
                .get(&format!("/api/research/detail?slug={}", encode(&slug)))
                .await?;
            let summary = format!(
                "{} [{}] {} · next: {}\n\n== REPORT ==\n{}\n\n== QUESTIONS ==\n{}\n\n== JOURNAL (tail) ==\n{}",
                text(&r["name"]),
                text(&r["status"]),
                text(&r["phase"]),
                text(&r["next_action"]),
                text(&r["report"]),
                text(&r["questions"]),
                text(&r["journal"])
            );
            output(a, &r, &summary);
        }
        ResearchRequest::Control(body) => {
            let action = text(&body["action"]).to_owned();
            let slug = text(&body["slug"]).to_owned();
            let r = c.post("/api/research/control", body).await?;
            let summary = format!("{action}d {slug}");
            output(a, &r, &summary);
        }
        ResearchRequest::Msg(body) => {
            let r = c.post("/api/research/msg", body).await?;
            let summary = if r["delivered"] == true {
                "delivered to director"
            } else {
                "queued in INBOX.md"
            };
            output(a, &r, summary);
        }
    }
    Ok(())
}

fn build_reload_body(a: &Args) -> V {
    if a.has("modules") {
        let mods: Vec<&str> = a
            .get("modules")
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .collect();
        json!({ "modules": mods })
    } else {
        json!({})
    }
}

async fn reload(c: &Client, a: &Args) -> Result<()> {
    let body = build_reload_body(a);
    let r = c.post("/api/admin/reload", body).await?;
    let reloaded: Vec<&str> = list(&r["reloaded"])
        .iter()
        .map(text)
        .filter(|s| !s.is_empty())
        .collect();
    let list_str = if reloaded.is_empty() {
        "(nothing)".to_owned()
    } else {
        reloaded.join(", ")
    };
    let summary = format!("reloaded: {list_str} — terminals untouched");
    output(a, &r, &summary);
    Ok(())
}

fn resolve_base_url() -> Result<String> {
    let custom = env::var("CCD_BASE").unwrap_or_default();
    if !custom.is_empty() {
        return Ok(custom.trim_end_matches('/').to_owned());
    }
    let hook = env::var("ACH_HOOK_PORT").unwrap_or_else(|_| "7777".into());
    let port = env::var("CCD_PORT").unwrap_or(hook);
    let n = port
        .parse::<u16>()
        .ok()
        .filter(|n| *n > 0)
        .ok_or("Hub 포트를 확인하세요.")?;
    Ok(format!("http://127.0.0.1:{n}"))
}

fn url(a: &Args) -> Result<()> {
    let base = resolve_base_url()?;
    let v = json!({ "url": base });
    output(a, &v, &base);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(items: &[&str]) -> Args {
        Args::parse(items.iter().map(|s| (*s).to_owned())).unwrap()
    }

    #[test]
    fn notice_body_builder() {
        let a = parse(&["notice", "hello", "world", "--to", "t:1,t:2", "--board-only=1"]);
        let body = build_notice_body(&a).unwrap();
        assert_eq!(body["text"], "hello world");
        assert_eq!(body["to"], "t:1,t:2");
        assert_eq!(body["boardOnly"], true);

        let empty = parse(&["notice"]);
        assert!(build_notice_body(&empty).is_err());
    }

    #[test]
    fn operator_post_builder() {
        assert!(build_operator_post("").unwrap().is_none());
        assert!(build_operator_post("status").unwrap().is_none());
        assert_eq!(build_operator_post("start").unwrap().unwrap(), json!({}));
        assert_eq!(
            build_operator_post("stop").unwrap().unwrap(),
            json!({ "action": "stop" })
        );
        assert_eq!(
            build_operator_post("restart").unwrap().unwrap(),
            json!({ "action": "restart" })
        );
        assert_eq!(
            build_operator_post("save").unwrap().unwrap(),
            json!({ "action": "save" })
        );
        assert!(build_operator_post("bogus").is_err());
    }

    #[test]
    fn switch_body_builder() {
        let by_term = parse(&[
            "switch",
            "t:3",
            "--account",
            "acc-1",
            "--model",
            "claude-sonnet-4-6",
            "--effort",
            "high",
            "--no-skip-permissions",
            "--force",
        ]);
        let body = build_switch_body(&by_term).unwrap();
        assert_eq!(body["sessionId"], "");
        assert_eq!(body["termId"], "3");
        assert_eq!(body["account"], "acc-1");
        assert_eq!(body["model"], "claude-sonnet-4-6");
        assert_eq!(body["effort"], "high");
        assert_eq!(body["skip"], false);
        assert_eq!(body["force"], true);
        assert_eq!(body["cont"], true);

        let by_session = parse(&["switch", "abc-123"]);
        let body2 = build_switch_body(&by_session).unwrap();
        assert_eq!(body2["sessionId"], "abc-123");
        assert_eq!(body2["termId"], "");
        assert_eq!(body2["account"], "auto");

        let bad_term = parse(&["switch", "t:abc"]);
        assert!(build_switch_body(&bad_term).is_err());
    }

    #[test]
    fn research_request_builder() {
        assert!(matches!(
            build_research_request(&parse(&["research"])).unwrap(),
            ResearchRequest::List
        ));
        match build_research_request(&parse(&[
            "research",
            "new",
            "demo",
            "--direction",
            "explore",
            "--venue",
            "ICML",
        ]))
        .unwrap()
        {
            ResearchRequest::New(v) => {
                assert_eq!(v["name"], "demo");
                assert_eq!(v["direction"], "explore");
                assert_eq!(v["venue"], "ICML");
            }
            _ => panic!("expected New"),
        }
        match build_research_request(&parse(&["research", "detail", "demo"])).unwrap() {
            ResearchRequest::Detail(slug) => assert_eq!(slug, "demo"),
            _ => panic!("expected Detail"),
        }
        match build_research_request(&parse(&["research", "pause", "demo"])).unwrap() {
            ResearchRequest::Control(v) => {
                assert_eq!(v["slug"], "demo");
                assert_eq!(v["action"], "pause");
            }
            _ => panic!("expected Control"),
        }
        match build_research_request(&parse(&["research", "msg", "demo", "hello", "director"]))
            .unwrap()
        {
            ResearchRequest::Msg(v) => {
                assert_eq!(v["slug"], "demo");
                assert_eq!(v["text"], "hello director");
            }
            _ => panic!("expected Msg"),
        }
    }

    #[test]
    fn reload_and_usage_builders() {
        assert_eq!(build_reload_body(&parse(&["reload"])), json!({}));
        assert_eq!(
            build_reload_body(&parse(&["reload", "--modules", "gpu, research"])),
            json!({ "modules": ["gpu", "research"] })
        );
        assert_eq!(usage_path(&parse(&["usage"])), "/api/usage");
        assert_eq!(usage_path(&parse(&["usage", "--force"])), "/api/usage?force=1");
    }
}

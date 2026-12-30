use napi_derive::napi;

fn valid(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| {
            if matches!(i, 8 | 13 | 18 | 23) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}

#[napi]
pub fn codex_recovery(args: Vec<String>, session: String) -> Vec<String> {
    let at = |i| args.get(i).map(String::as_str).unwrap_or("");
    let mut i = if at(0).eq_ignore_ascii_case("/c") {
        2.min(args.len())
    } else {
        0
    };
    if at(i) == "--no-daemon" {
        i += 1;
    }
    if at(i) == "-c"
        && at(i + 1)
            .to_ascii_lowercase()
            .strip_prefix("shell_environment_policy.set.hub_project_run_id=\"")
            .and_then(|s| s.strip_suffix('"'))
            .is_some_and(|s| s.len() == 36 && s.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
    {
        i += 2;
    }
    if at(i) == "--dangerously-bypass-approvals-and-sandbox" {
        i += 1;
    }
    let mut result = args[..i].to_vec();
    let id = if valid(&session) {
        &session
    } else if at(i) == "resume" && (valid(at(i + 1)) || at(i + 1) == "--last") {
        at(i + 1)
    } else {
        return result;
    };
    result.extend(["resume".into(), id.to_string()]);
    result
}

#[napi]
pub fn recovery_args(
    cli: String,
    args: Vec<String>,
    session: String,
    model: Vec<String>,
) -> Vec<String> {
    let has = |flag: &str| args.iter().any(|s| s == flag);
    if cli == "claude" {
        let mut out = vec!["--resume".into(), session];
        if has("--dangerously-skip-permissions") {
            out.push("--dangerously-skip-permissions".into());
        }
        out.extend(model);
        return out;
    }
    if cli != "codex" && cli != "agy" {
        return args;
    }
    let mut out = Vec::new();
    let mut iter = args.into_iter().peekable();
    while let Some(a) = iter.next() {
        if matches!(a.as_str(), "--model" | "-m" | "--effort")
            || (a == "-c"
                && iter
                    .peek()
                    .is_some_and(|s| s.contains("model_reasoning_effort")))
        {
            iter.next();
        } else if !a.starts_with("--model=") && !a.starts_with("--effort=") {
            out.push(a);
        }
    }
    if cli == "agy"
        && !session.is_empty()
        && !out
            .iter()
            .any(|s| s == "--conversation" || s == "--continue")
    {
        out.extend(["--conversation".into(), session]);
    }
    let index = out
        .iter()
        .position(|s| cli == "codex" && s == "resume")
        .unwrap_or(out.len());
    out.splice(index..index, model);
    out
}

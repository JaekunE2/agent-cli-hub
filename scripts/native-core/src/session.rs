use napi_derive::napi;

#[napi]
pub fn session_id(claude: bool, args: Vec<String>, fallback: Option<String>) -> Option<String> {
    let value = |flag: &str| {
        args.iter()
            .position(|s| s == flag)
            .and_then(|i| args.get(i + 1))
            .filter(|s| !s.is_empty())
            .cloned()
    };
    if claude && args.iter().any(|s| s == "--session-id") {
        return value("--session-id");
    }
    value("--resume")
        .or_else(|| value("--conversation"))
        .or_else(|| value("resume").filter(|id| !id.starts_with('-')))
        .or(fallback)
}

#[napi]
pub fn check_target(
    current: bool,
    exited: bool,
    allow_exited: bool,
    expected: Option<String>,
    actual: Option<String>,
) -> String {
    let code = if !current {
        "TERMINAL_CHANGED"
    } else if exited && !allow_exited {
        "TERMINAL_EXITED"
    } else if expected
        .as_ref()
        .is_some_and(|s| s.is_empty() || Some(s) != actual.as_ref())
    {
        "SESSION_CHANGED"
    } else {
        ""
    };
    code.into()
}

#[napi]
pub fn session_order(ids: Vec<f64>, busy: Vec<bool>) -> napi::Result<Vec<u32>> {
    if ids.len() != busy.len() {
        return Err(napi::Error::from_reason("Invalid session list"));
    }
    let mut order: Vec<_> = (0..ids.len()).collect();
    order.sort_by(|&a, &b| {
        busy[b].cmp(&busy[a]).then_with(|| {
            ids[b]
                .partial_cmp(&ids[a])
                .unwrap_or(std::cmp::Ordering::Equal)
        })
    });
    Ok(order.into_iter().map(|i| i as u32).collect())
}

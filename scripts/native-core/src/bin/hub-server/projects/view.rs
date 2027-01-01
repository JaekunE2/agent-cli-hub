use super::*;
mod handoff;
mod timeline;
pub(super) mod children;
pub(super) mod review;

pub(super) fn pick(row: &V, keys: &str) -> V {
    let mut out = json!({});
    for key in keys.split_whitespace() {
        if let Some(v) = row.get(key) {
            if !v.is_array() && !v.is_object() { out[key] = v.clone(); }
        }
    }
    out
}

pub(super) fn summary(row: &V) -> V {
    let mut out = pick(row,"id name cwd agent autopilot revision updatedAt currentVersion pausedAt archivedAt");
    out["summaryOnly"] = json!(true);
    for key in ["termIds","sessionIds","sessionRuns","resources"] { out[key] = row[key].clone(); }
    out["versions"] = V::Array(row["versions"].as_array().into_iter().flatten().map(|v| pick(v,"number")).collect());
    out["tasks"] = V::Array(row["tasks"].as_array().into_iter().flatten().map(|t| {
        let mut task = pick(t,"id title version stage lastSessionId termId");
        if t["lastRun"].is_object() { task["lastRun"] = pick(&t["lastRun"],"termId apiChatId"); }
        task
    }).collect());
    out
}

pub(super) fn restore(row: &mut V, source: &V) -> Option<()> {
    for key in ["pausedAt","archivedAt","updatedAt","revision"] {
        if !source[key].is_number() { row.as_object_mut()?.remove(key); }
    }
    let keys = "revision updatedAt currentVersion pausedAt archivedAt agent model account effort serviceTier autopilot \
                autoCloseDoneTerms planFirst useWiki autoModel nativeChecks earlyChecks maxConcurrent mcpFallbackAgent";
    for (k,v) in pick(source,keys).as_object()? { row[k] = v.clone(); }
    row["worktreeIsolation"]=json!(source["worktreeIsolation"]==true);
    settings::apply(row,source)?;
    if let Some(runs)=source["fileRuns"].as_array(){
        row["fileRuns"]=V::Array(runs.iter().map(|r|pick(r,"id taskId title preparedAt startedAt completingAt finishedAt error")).collect());
    }
    for key in ["termIds","linkedProjects"] {
        if let Some(ids) = source[key].as_array() {
            row[key] = V::Array(ids.iter().filter(|s| s.is_string()).cloned().collect());
        }
    }
    for (v,old) in row["versions"].as_array_mut()?.iter_mut().zip(source["versions"].as_array().into_iter().flatten()) {
        for (k,s) in pick(old,"baseCommit completedCommit snapshotId workspace").as_object()? {
            if s.is_string() { v[k] = s.clone(); }
        }
    }
    for (t,old) in row["tasks"].as_array_mut()?.iter_mut().zip(source["tasks"].as_array()?) {
        restore_task(t, old)?;
        if source["nativeChecks"]==true{links::activity::restore(t,old)}
        handoff::apply(t,old);
        timeline::apply(t,old);
        review::show(t,old,false);
    }
    children::attach(row,source);
    edit::run::auto::decorate(row);
    Some(())
}

fn restore_task(task: &mut V, old: &V) -> Option<()> {
    let keys = "role agent account model effort serviceTier termId autoExclude reviewStatus reviewPaused \
                leaderTurnId lastSessionId retryCount mergeCommit mergeTip mergeTermId worktreePath";
    for (k,v) in pick(old,keys).as_object()? { task[k] = v.clone(); }
    if old["lastRun"].is_object() {
        task["lastRun"] = pick(&old["lastRun"],"termId apiChatId apiAttemptId fileRunId agent source startedAt endedAt apiState autoModel model effort serviceTier reason selectionStale");
    }
    if old["launchBlock"].is_object(){task["launchBlock"]=pick(&old["launchBlock"],"agent source message at");}
    if old["nativeLaunch"].is_object(){task["dispatchWait"]=json!(true)}
    if old["aiChoice"].is_object(){task["aiChoice"]=pick(&old["aiChoice"],"agent model effort reason");}
    if old["apiExecution"].is_object() { task["apiExecution"] = settings::api(&old["apiExecution"])?; }
    let status = old["reviewStatus"].as_str().unwrap_or("");
    task["stage"] = json!(match old["stage"].as_str() {
        Some("review") if old.get("reviewPaused").is_none() && matches!(status,"rejected"|"error") => {
            task["reviewPaused"] = json!(true);
            "doing"
        }
        Some("review") if matches!(status,"merge-pending"|"merge-integrating"|"merge-session"|"merge-blocked") => "merge",
        Some(stage @ ("planned"|"doing"|"review"|"merge"|"done")) => stage,
        _ => "planned",
    });
    Some(())
}

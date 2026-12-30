use super::*;

async fn verify(h:&Hub,b:&V)->Result<V>{
    binding::busy(h,b).await?;
    let sid=text(&b["sessionId"]).to_string();
    let v=tokio::task::spawn_blocking(move||{
        if !sid.is_empty() && (crate::history::policy::read().ok_or(IO)?.hidden.contains(&sid) ||
           crate::history::policy::archived().ok_or(IO)?.contains(&sid)){return Err(FORBID)}
        get("/api/delegation/config",None,false)
    }).await.map_err(|_|IO)??;
    let cfg=&v["config"];
    if cfg["mode"]=="off" || !rows(&cfg["allowedAgents"]).contains(&b["agent"]){return Err(FORBID)}
    Ok(cfg.clone())
}

// A machine-initiated call cannot choose a different account, add context after approval,
// invoke tools, bypass a changed terminal binding, or recursively delegate.
pub(crate) async fn authorize(h:&Hub,b:&V)->Result<V>{
    apply(h,b,None).await
}
// Only the private local composer path can supply the configuration captured
// before the primary delivery. Never infer auto-approval from request fields.
pub(crate) async fn cooperate(h:&Hub,b:&V,expected:&V)->Result<V>{
    apply(h,b,Some(expected)).await
}
async fn apply(h:&Hub,b:&V,expected:Option<&V>)->Result<V>{
    let agent=text(&b["agent"]);
    let term=binding::term_id(&b["termId"]);
    let q=text(&b["question"]).trim();
    let call=text(&b["callId"]);
    if term.is_empty() || !b["expectedStartedAt"].is_u64() || !matches!(agent,"codex"|"claude"|"agy") ||
        b.get("depth").is_some_and(|v|v!=0) || !text(&b["selectedText"]).is_empty() ||
        b["reviewWithMain"]==true || q.is_empty() || q.chars().count()>6000 {return Err(FORBID)}
    if !call.is_empty() && (!call.starts_with("dc-") || call.len()>83 ||
        !call.bytes().all(|v|v.is_ascii_alphanumeric()||matches!(v,b'-'|b'_'))){return Err(BAD)}
    let cfg=verify(h,b).await?;
    if expected.is_some_and(|prior|prior!=&cfg){return Err(CONFLICT)}
    counts::check(&cfg,b,false)?;
    let question=crate::redaction::clean(q,&h.auth.token);
    let query=json!({"sessionId":text(&b["sessionId"]),"termId":term,"agent":agent,"callId":call,
        "question":question,"account":cfg["accounts"][agent],"model":cfg["models"][agent],
        "effort":cfg["efforts"][agent],"allowReadTools":false});
    if expected.is_none()||cfg["mode"]!="auto"{ask(h,&query).await?;}
    if verify(h,b).await?!=cfg{return Err(CONFLICT)}
    counts::check(&cfg,b,true)?;
    Ok(query)
}

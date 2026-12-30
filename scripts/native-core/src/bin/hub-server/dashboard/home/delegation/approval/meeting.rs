use super::*;
// Project dialogue never inherits a session, terminal, account override or tools.
pub(crate) fn meeting(b:&V)->Result<V>{
    let agent=text(&b["agent"]);
    if !matches!(agent,"codex"|"claude"|"agy"){return Err(BAD)}
    let id=text(&b["projectId"]);
    if id.trim().is_empty()||id.len()>180{return Err(BAD)}
    let cfg=get("/api/delegation/config",None,false)?["config"].take();
    if cfg["mode"]=="off" || !rows(&cfg["allowedAgents"]).contains(&b["agent"]){return Err(FORBID)}
    if cfg["mode"]!="auto"{return Err(StatusCode::PRECONDITION_REQUIRED)}
    counts::check(&cfg,&json!({"sessionId":format!("project:{id}")}),true)?;
    Ok(json!({"agent":agent,"callId":b["callId"],"question":b["question"],
        "account":cfg["accounts"][agent],"model":cfg["models"][agent],"effort":cfg["efforts"][agent]}))
}

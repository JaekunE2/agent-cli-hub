use super::*;
// Only called for a loopback AI Relay workflow with its local signature already
// verified. The agent, model and account must stay fixed during user approval.
pub(crate) async fn workflow(h:&Hub,b:&V)->Result<V>{
    let read=||tokio::task::spawn_blocking(review_config);
    let cfg=read().await.map_err(|_|IO)??;
    let policy=if cfg["relay"].is_object(){&cfg["relay"]}else{&cfg};
    let agent=text(&b["agent"]);
    if !matches!(agent,"codex"|"claude"|"agy")||!rows(&policy["allowedAgents"]).contains(&b["agent"]){
        return Err(FORBID)
    }
    let q=crate::redaction::clean(text(&b["question"]).trim(),&h.auth.token);
    let query=json!({"agent":agent,"question":q,"allowReadTools":false,"account":cfg["accounts"][agent],
        "model":cfg["models"][agent],"effort":cfg["efforts"][agent]});
    match text(&policy["mode"]){
        "auto"=>(),
        "confirm"=>ask(h,&query).await?,
        _=>return Err(FORBID),
    }
    if read().await.map_err(|_|IO)??!=cfg{return Err(CONFLICT)}
    Ok(query)
}

use super::*;
pub(super) async fn resume(h:&Hub,b:V)->std::result::Result<V,Reply>{
    let _guard=HOSTS.read().await;
    let all=h.host.info(&h.auth.token).await.map_err(|_|error(IO))?;
    let t=rows(&all["terms"]).iter().find(|v|v["id"]==b["id"]).ok_or_else(||error(CHANGED))?;
    if t["exited"].is_null()||b.get("startedAt").is_some_and(|at|*at!=t["startedAt"]){
        return Err(error(CHANGED))
    }
    let prior=json!({"id":t["id"],"startedAt":t["startedAt"]});
    let meta=t["meta"].clone();
    let mut body=tokio::task::spawn_blocking(move||prepare(&meta)).await.map_err(|_|error(IO))??;
    body["priorRemote"]=prior;
    start_pty(h,body).await
}
fn prepare(m:&V)->std::result::Result<V,Reply>{
    let r=&m["remoteRun"];
    let cli=text(&r["cli"]);
    let name=text(&r["tmuxSession"]);
    if !matches!(cli,"claude"|"codex")||m["agent"]!=cli||
       !name.strip_prefix(&format!("hub-{cli}-")).is_some_and(|s|s.len()==12&&s.bytes().all(|b|b.is_ascii_hexdigit())){
        return Err(error(BAD))
    }
    let id=text(&r["hostId"]);
    let s=server(id).map_err(error)?;
    if r["serverIdentity"]!=identity(&s){return Err(error(CHANGED))}
    let prefix=probe::path(&s);
    ssh::execute(&s,&format!("{prefix}; tmux has-session -t ={name}"),12)
        .map_err(|_|error((Code::CONFLICT,"원격 연결과 기존 tmux 세션을 확인하세요.")))?;
    if server(id).map_err(error)?!=s{return Err(error(CHANGED))}
    let mut meta=json!({"kind":cli,"agent":cli,"remoteRun":r});
    for k in ["title","model","effort","customTitle"]{
        if let Some(v)=m[k].as_str(){meta[k]=v.into()}
    }
    spec(&s,meta,format!("{prefix}; exec tmux attach-session -t ={name}"))
}

use super::*;
mod cursor;
mod accounts;
mod idle;
pub use idle::notify;

async fn check(id:&str)->Result<()>{
    let key=id.to_owned();
    spawn_blocking(move||disk::check(&key)).await.map_err(|_|IO)?
}

pub async fn get(q: Params,remote: bool) -> Result<V> {
    let Some(id) = q.get("id").filter(|s|!s.is_empty()) else {
        return spawn_blocking(move|| {
            let mut v = disk::list(&q)?;
            if let Some(agent) = q.get("agent").filter(|s|!remote && cli::supports(s)) {
                v["accounts"] = accounts::choices(agent)?;
            }
            Ok(v)
        }).await.map_err(|_| IO)?
    };
    if let Some(job) = runtime::active(id)? {
        check(id).await?;
        let mut changes = job.changed.subscribe();
        let first = job.view(&q)?;
        if first["changed"] != false || q.get("wait").is_none_or(|v|v!="1") {return Ok(first)}
        if tokio::time::timeout(Duration::from_secs(20),changes.changed()).await.is_err() {check(id).await?;return Ok(first)}
        tokio::time::sleep(Duration::from_millis(40)).await;
        if let Some(next) = runtime::active(id)? {check(id).await?;return next.view(&q)}
    }
    idle::load(q).await
}

pub fn make(c: &V, state: Option<&runtime::Live>, q: &Params) -> V {
    let mut out = disk::summary(c,state.is_some());
    out["revision"] = json!(rows(&c["messages"]).len());
    out["settingsRevision"] = json!(num(&c["settingsRevision"]));
    out["messageReferences"] = json!(true);
    out["deliveryReceipts"] = json!(true);
    out["fullFolderAccess"] = json!(false);
    if c["agent"]=="local" && c["projectServer"].is_null() && notice::ordinary(c,&json!({"role":"user"})){
        out["canReviewEdits"]=json!(true);
        out["allowFileChanges"]=json!(c["editScope"].is_string());
        out["canReviewCommands"]=json!(true);
        out["allowHostCommands"]=json!(c["commandScope"].is_string());
    }
    for k in ["error","effort"] { if let Some(v) = c.get(k) { out[k] = v.clone() } }
    if let Some(s)=state{
        if let Some(pending)=&s.question{
            out["prompt"]=if pending.view["localOnly"]==true&&q.contains_key("_remoteView"){
                // Keep the remote cursor stable without revealing the local prompt or its approval ID.
                json!({"id":"local-review","title":"허브 PC에서 도구 요청을 확인해 주세요.","buttons":[]})
            }else{pending.view.clone()}
        }
    }else if let Some(prompt)=questions::display(c){out["prompt"]=prompt}
    project::held::live::display(c,&mut out);
    let tools = state.map_or(&[][..],|s|s.tools.as_slice());
    out["toolCount"] = json!(tools.len());
    out["toolFinished"] = json!(tools.iter().filter(|t|t["outcome"]!="running").count());
    out["toolSeq"] = json!(state.map_or(0,|s|s.seq));
    out["phase"] = json!(state.map_or("",|s|s.phase));
    cursor::slice(c,q,state,out)
}

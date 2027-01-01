use super::*;

pub fn save(job: &Job,stopped: bool,result: Result<()>) -> Result<Option<Arc<Job>>> {
    let _write = settings::WRITE.lock().map_err(|_| IO)?;
    ACTIVE.lock().map_err(|_| IO)?.remove(&job.id);
    let (db,mut doc) = disk::load(&job.id)?;
    let mut live = job.live.lock().map_err(|_| IO)?;
    if doc["messages"] != live.doc["messages"] || doc["settingsRevision"] != live.doc["settingsRevision"] ||
        doc["status"] != "working" {return Err(CONFLICT)}
    let status = if stopped || *job.stop.borrow() {"stopped"} else if result.is_ok() {"done"} else {"failed"};
    let error = if status=="failed" {result.err().map_or(IO.1,|e|e.1)} else {""};
    if !live.partial.is_empty() || !live.tools.is_empty() || !error.is_empty() {
        let mut msg = json!({"id":uuid()?,"role":"assistant","ts":now(),"model":doc["account"],"text":live.partial});
        if live.provider_report.is_object(){msg["providerReport"]=live.provider_report.take()}
        if !error.is_empty() {
            msg["error"] = json!(error);
            if job.cli {msg["code"]=json!(cli::failure::code(error))}
        }
        if !live.tools.is_empty() {
            for tool in &mut live.tools {
                if tool["outcome"] == "running" {tool["outcome"] = json!("stopped")}
            }
            msg["tools"] = json!(live.tools);
        }
        doc["messages"].as_array_mut().ok_or(IO)?.push(msg);
    }
    if doc["agent"]=="codex" {
        if status=="stopped" {doc["pendingQuestions"]=json!([])}
        else if let Some(q)=live.doc.get("pendingQuestions"){doc["pendingQuestions"]=q.clone()}
    }
    if let Some(id)=rows(&doc["messages"]).iter().rev().find(|m|m["role"]=="user").map(|m|m["id"].clone()){
        delivery::settle(&mut doc,&id,status)
    }
    doc["updatedAt"] = json!(now());
    doc["status"] = json!(status);
    doc["error"] = json!(error);
    if status=="done" && doc["agent"]=="local" && !rows(&doc["queue"]).is_empty() {
        let mut next = doc.clone();
        if let Ok(true) = delivery::dequeue(&mut next) {
            db.save(&next)?;
            return register(next,job.remote,false).map(Some)
        }
    }
    db.save(&doc)?;
    Ok(None)
}

use super::*;

static CHANGES: LazyLock<tokio::sync::broadcast::Sender<String>> =
    LazyLock::new(||tokio::sync::broadcast::channel(64).0);

pub fn notify(id: String) {
    let _ = CHANGES.send(id);
}

async fn snapshot(q: Params) -> Result<V> {
    spawn_blocking(move|| {
        let id = q.get("id").ok_or(MISSING)?;
        let _lock = settings::WRITE.lock().map_err(|_| IO)?;
        if let Some(job) = runtime::active(id)? {disk::check(id)?;return job.view(&q)}
        let (_,doc) = disk::visible(id)?;
        Ok(make(&doc,None,&q))
    }).await.map_err(|_| IO)?
}

pub async fn load(q: Params) -> Result<V> {
    if q.get("wait").is_none_or(|s|s!="1") || !q.contains_key("after") {return snapshot(q).await}
    let mut changed = CHANGES.subscribe();
    let first = snapshot(q.clone()).await?;
    if first["changed"] != false {return Ok(first)}
    let wait = async {
        while let Ok(id) = changed.recv().await {
            if q.get("id") == Some(&id) {break}
        }
    };
    if tokio::time::timeout(Duration::from_secs(20),wait).await.is_err(){check(q.get("id").ok_or(MISSING)?).await?;return Ok(first)}
    snapshot(q).await
}

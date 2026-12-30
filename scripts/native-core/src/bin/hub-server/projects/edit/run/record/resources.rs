use super::*;

// Keep the same per-task history as the web Hub. The terminal and the
// resource record are committed under the existing sessions write lock.
pub(super) fn append(data:&mut V,c:&V,entry:V)->Result<()>{
    let key=c["projectId"].as_str().ok_or(IO)?;
    let task=c["taskId"].as_str().ok_or(IO)?;
    let link=data["links"].as_object_mut().ok_or(IO)?.entry(key).or_insert_with(||json!({"ids":[]}));
    let map=link.as_object_mut().ok_or(IO)?.entry("vaultRuns").or_insert_with(||json!({}));
    let log=map.as_object_mut().ok_or(IO)?.entry(task).or_insert_with(||json!([]));
    log.as_array_mut().ok_or(IO)?.push(entry);
    Ok(())
}

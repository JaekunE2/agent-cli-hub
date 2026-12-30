use super::*;
pub fn post(b:&V)->Result<()> {
    let scope=keys(b)?;
    let first=scope.first().ok_or(MISSING)?;
    let _lock=LOCK.lock().map_err(|_|IO)?;
    if b["action"]=="import" {
        let rows=b["entries"].as_array().ok_or(UNSUPPORTED)?;
        let (file,mut list)=read(first)?;
        let orig=list.len();
        for item in rows.iter().skip(rows.len().saturating_sub(30)) {
            let id=text(&item["id"]);
            if valid(id,"dc-") && matches!(text(&item["status"]),"done"|"error") &&
                matches!(text(&item["agent"]),"codex"|"claude"|"agy") && !list.iter().any(|r|r["id"]==id){
                list.push(base(b,item,id)?);
            }
        }
        return if orig!=list.len(){write(file,list)}else{Ok(())}
    }
    if !valid(text(&b["callId"]),"dc-") || !matches!(text(&b["action"]),""|"remove"|"delete"){return Err(UNSUPPORTED)}
    for key in &scope {
        let (file,mut list)=read(key)?;
        if let Some(r)=list.iter_mut().find(|r|r["id"]==b["callId"] && r["status"]!="deleted") {
            if r["status"]=="running" && jobs::find(text(&r["jobId"])).is_ok_and(|j|j.running()) {return Err(CONFLICT)}
            *r=json!({"id":b["callId"],"status":"deleted"});
            write(file,list)?;
        }
    }
    Ok(())
}

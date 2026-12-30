use super::*;
pub fn admit(b:&V)->Result<V>{
    let item=&b["item"];
    let runs=rows(&b["runs"]);
    let mut action=json!({});
    let mut run=json!({"id":b["id"],"scheduleId":item["id"],"scheduleRevision":item["revision"],
        "trigger":b["kind"],"slotAt":iso(number(&b["slot"])?)?,"createdAt":iso(number(&b["now"])?)?,
        "startedAt":null,"finishedAt":null,"durationMs":null,"status":"queued","reason":null,
        "exitCode":null,"sessionId":null,"outputSummary":"","errorSummary":"","targetSnapshot":null});
    let queued=runs.iter().position(|r|r["status"]=="queued");
    let live=runs.iter().position(occupied);
    if item["overlap"]=="replace"{
        action["cancel"]=json!(queued);
        if let Some(i)=live{
            if runs[i]["reason"]=="WORKER_UNCERTAIN"{run["reason"]=json!("WORKER_UNCERTAIN")}
            else{action["stop"]=json!(i)}
        }
    }else if item["overlap"]=="skip"&&(queued.is_some()||live.is_some()){
        action["skip"]=json!("OVERLAP")
    }else if queued.is_some(){action["skip"]=json!("QUEUE_FULL")}
    action["run"]=run;
    Ok(action)
}
fn millis(v:&V)->Option<i64>{
    chrono::DateTime::parse_from_rfc3339(text(v)).ok().map(|d|d.timestamp_millis())
}
pub fn finish(b:&V)->Result<V>{
    let r=&b["result"];
    let start=if yes(&r["startedAt"]){&r["startedAt"]}else{&b["startedAt"]};
    let end=if yes(&r["finishedAt"]){r["finishedAt"].clone()}else{json!(iso(number(&b["now"])?)?)};
    let duration=millis(start).zip(millis(&end)).map(|(a,z)|(z-a).max(0));
    let session=if r["sessionId"].is_null(){&b["sessionId"]}else{&r["sessionId"]};
    let mut patch=json!({"status":b["status"],"reason":b["reason"],"startedAt":start,"finishedAt":end,
        "durationMs":duration,"exitCode":r["exitCode"],"sessionId":session,
        "outputSummary":r["outputSummary"],"errorSummary":r["errorSummary"]});
    if yes(&r["verificationStatus"]){patch["verificationStatus"]=r["verificationStatus"].clone()}
    if b["status"]=="succeeded"&&yes(&r["appOutput"])&&yes(&b["app"]){patch["appOutput"]=r["appOutput"].clone()}
    Ok(patch)
}

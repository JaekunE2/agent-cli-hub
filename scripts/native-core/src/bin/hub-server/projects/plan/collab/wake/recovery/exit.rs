use super::*;
pub(super) fn crashed(c:&Room,t:&V,since:u64)->Option<V>{
    let r=&t["lastRun"];
    let at=r["crashAt"].as_u64()?;
    let sid=&t["lastSessionId"];
    if at<since||at>c.at||c.at-at>=900_000||t["stage"]!="doing"||t["reviewPaused"]!=true||
        t["reviewStatus"]!="error"||t["autoExclude"]==true||t["apiExecution"].is_object()||
        t["launchBlock"].is_object()||t["dispatchWait"]==true||!r["promptDigest"].is_string()||
        !c.people.iter().any(|m|m["sessionId"]==*sid&&m["taskId"]==t["id"]){return None}
    let same=|v:&V|v["projectTask"]["projectId"]==c.p["id"]&&v["projectTask"]["taskId"]==t["id"];
    if c.terms.iter().any(|v|v["exited"].is_null()&&(same(v)||v["sessionId"]==*sid)){return None}
    let term=c.terms.iter().find(|v|v["id"]==r["termId"]&&v["sessionId"]==*sid&&same(v))?;
    if matches!(term["exited"].as_u64()?,0|130|137|143|3221225786)||
        term["startedAt"]!=r["startedAt"]||term["agent"]!=r["agent"]||term["projectTask"]["runId"]!=r["runId"]||
        term["account"]["id"]!=r["account"]||term["turnAborted"]==true||term["queuedChatCount"]!=0||
        term["restoring"]==true||term["needsInput"]==true||term["hibernation"]==true||
        term["dispatchPending"]==true||!text(&term["startupBlock"]).is_empty(){return None}
    let row=json!({"termId":term["id"],"startedAt":term["startedAt"],"sessionId":sid,
        "agent":term["agent"],"taskId":t["id"],"lastInputAt":term["lastInputAt"]});
    let sub=policy(c,&row)?;
    (sub["pending"]!=true&&rows(&sub["done"]).len()<8).then_some(row)
}

use super::*;

// A new Codex or AGY terminal may not have bound its transcript yet.
pub(super) fn observe(s:&State,id:&Value)->Reply{
    let Some(run)=id.as_str().filter(|r|r.len()==36&&r.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'))
        else{return fail(400,"Invalid scheduled run")};
    let terms=s.terms.values().filter(|t|t.meta["scheduleRunId"]==run).take(2).map(|t|{
        let m=&t.meta;
        let r=&m["scheduleReceipt"];
        json!({"id":t.id,"startedAt":t.started,"pid":t.pid,"lastInputAt":t.write,"lastOutputAt":t.output_at,
            "exited":t.exited,"queued":m["queuedChat"][0]["id"]==format!("schedule-{run}"),
            "meta":{"agent":m["agent"],"sessionId":m["sessionId"],"scheduleRunId":run,
                "turnEndedAt":m["turnEndedAt"],"turnStoppedAt":m["turnStoppedAt"],"turnAborted":m["turnAborted"],
                "scheduleReceipt":{"runId":r["runId"],"ok":r["ok"],"state":r["state"],"at":r["at"]}}})
    }).collect::<Vec<_>>();
    (200,json!({"pid":std::process::id(),"runtime":"rust","observed":true,"terms":terms}))
}


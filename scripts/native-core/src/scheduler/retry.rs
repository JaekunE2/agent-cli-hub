use super::*;
use crate::{delivery::{Schedule,Run,retry_indexes},dispatch::confirmed_failure};
pub fn eligible(b:&V)->V{
    let runs=rows(&b["runs"]).iter().map(|r|{
        let status=text(&r["status"]);
        let reason=text(&r["reason"]);
        let failed=confirmed_failure(status.into(),yes(&r["verificationStatus"]),yes(&r["app"]),
            reason.into(),r["exitCode"].as_i64().is_some_and(|n|n!=0));
        Run{id:text(&r["id"]).into(),schedule:text(&r["scheduleId"]).into(),
            revision:r["scheduleRevision"].as_f64().unwrap_or(-1.),uncertain:reason=="WORKER_UNCERTAIN",
            busy:occupied(r)||status=="queued",failed,parent:text(&r["parentRunId"]).into(),
            source:text(&r["parentScheduleId"]).into()}
    }).collect();
    let items=rows(&b["items"]).iter().map(|s|Schedule{
        id:text(&s["id"]).into(),revision:s["revision"].as_f64().unwrap_or(-2.),
        archived:s["state"]=="archived",session:text(&s["session"]).into(),
        trigger:if s["state"]=="active"&&s["trigger"]["event"]=="agent"{
            text(&s["trigger"]["target"]).into()
        }else{String::new()}
    }).collect();
    json!(retry_indexes(runs,items))
}

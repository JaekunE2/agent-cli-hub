use super::*;
fn valid(phase:&str)->bool{
    matches!(phase,"planned"|"dependency"|"children"|"owner"|"limit"|"worktree"|"ready"|
        "starting"|"writing"|"awaiting-input"|"reply-queued"|"received"|"review-queued"|"review"|
        "merge-session"|"merge-integrating"|"merge-pending"|"merge-blocked"|"precheck"|"retry-queued"|
        "backoff"|"repair"|"paused"|"done")
}
pub(super) fn apply(task:&mut V,old:&V){
    let n=old["timeline"].as_array().map(Vec::as_slice).unwrap_or_default();
    let entries=n[n.len().saturating_sub(80)..].iter().filter_map(|r|{
        let p=r["phase"].as_str().filter(|p|valid(p))?;
        let at=r["at"].as_u64()?;
        let mut row=json!({"at":at,"phase":p});
        if let Some(agent)=r["agent"].as_str().filter(|s|matches!(*s,
            "codex"|"claude"|"cursor"|"agy"|"gemini"|"local"|"claude-api")){
            row["agent"]=json!(agent);
        }
        Some(row)
    }).collect::<Vec<_>>();
    if !entries.is_empty(){task["timeline"]=V::Array(entries)}
    let history=old["earlyTimes"].as_array().map(Vec::as_slice).unwrap_or_default();
    let early=history[history.len().saturating_sub(24)..].iter().filter_map(|r|{
        let (at,end)=(r["at"].as_u64()?,r["end"].as_u64()?);
        (at>0&&end>=at).then(||json!({"at":at,"end":end}))
    }).collect::<Vec<_>>();
    if !early.is_empty(){task["earlyTimes"]=V::Array(early)}
}
#[test]
fn timing_fields_only(){
    let mut task=json!({});
    apply(&mut task,&json!({"timeline":[{"at":3,"phase":"writing","agent":"codex","text":"secret"},
        {"at":4,"phase":"other"},{"at":7,"phase":"done","agent":"profile"}],
        "earlyTimes":[{"at":1,"end":2,"output":"secret"},{"at":2,"end":1}]}));
    assert_eq!(task,json!({"timeline":[{"at":3,"phase":"writing","agent":"codex"},
        {"at":7,"phase":"done"}],"earlyTimes":[{"at":1,"end":2}]}));
}

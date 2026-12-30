use super::*;
// Overlap the join window with the Git preview instead of delaying a click or scheduling a poll.
pub(super) fn open(p:&V,t:&V,at:u64)->bool{
    if p["autopilot"]!=true||t["autoExclude"]==true||rows(&t["writePaths"]).is_empty(){return false}
    let queued=t["mergeRun"]["queuedAt"].as_u64().or_else(||rows(&t["timeline"]).last()
        .filter(|r|matches!(text(&r["phase"]),"merge-blocked"|"merge-pending"))?["at"].as_u64());
    if !queued.is_some_and(|q|q<=at&&at-q<750){return false}
    let mut reviewing=false;
    for other in rows(&p["tasks"]).iter().filter(|r|r["id"]!=t["id"]&&r["version"]==t["version"]&&
        r["autoExclude"]!=true&&r["reviewPaused"]!=true&&!r["launchBlock"].is_object()){
        if other["stage"]=="planned"{
            let deps=other.get("prerequisites").unwrap_or(&other["after"]);
            if rows(deps).contains(&t["id"])||auto::deps::ready(p,other)&&scope::writes_overlap(t,other){return false}
        }
        if other["reviewStatus"]=="reviewing"&&!text(&other["worktreePath"]).is_empty()&&
            other["reviewRun"]["retryAt"].as_u64().unwrap_or(0)<=at&&
            other["startBase"]["commit"]==t["startBase"]["commit"]&&
            other["startBase"]["ref"]==t["startBase"]["ref"]&&!scope::writes_overlap(other,t){reviewing=true}
    }
    reviewing
}
#[test]
fn merge_window_never_waits_for_busy_or_blocking_work(){
    let mut p=json!({"autopilot":true,"tasks":[{"id":"b","reviewStatus":"reviewing","stage":"review",
        "worktreePath":"work","writePaths":["b"]}]});
    let t=json!({"id":"a","mergeRun":{"queuedAt":1000},"writePaths":["a"]});
    assert!(open(&p,&t,1749));
    assert!(!open(&p,&t,1750));
    p["tasks"][0]["reviewRun"]["retryAt"]=json!(3000);
    assert!(!open(&p,&t,1001));
    p["tasks"][0]["reviewRun"]["retryAt"]=json!(0);
    p["tasks"].as_array_mut().unwrap().push(json!({"id":"c","stage":"planned","after":["a"]}));
    assert!(!open(&p,&t,1001));
}

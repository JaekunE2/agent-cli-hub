use super::*;

// Only a unique, directly-owned host handle can be closed. Never guess by PID or probe console widths.
pub(super) fn permit(data:&V,p:&V,u:&V)->Result<V>{
    if u["operator"]==true||u["research"]==true||(!u["remoteRun"].is_null()&&u["remoteRun"]!=false)||u["appSession"]==true||u["retiring"]==true||
        !matches!(text(&u["agent"]),"codex"|"claude"|"agy"|"cursor")||
        u["startedAt"].as_u64().unwrap_or_default()==0||u["projectTask"]["projectId"]!=p["id"]||
        !rows(&p["termIds"]).contains(&u["id"])||rows(&data["projects"]).iter().any(|other|
            other["id"]!=p["id"]&&rows(&other["termIds"]).contains(&u["id"])){return Err(FROZEN)}
    let mut owners=rows(&p["tasks"]).iter().filter(|t|t["lastRun"]["termId"]==u["id"]);
    let t=owners.next().ok_or(FROZEN)?;
    let r=&t["lastRun"];
    if owners.next().is_some()||t["id"]!=u["projectTask"]["taskId"]||
        r["startedAt"]!=u["startedAt"]||r["agent"]!=u["agent"]||
        !crate::schedule::input::uuid(text(&r["runId"]))||r["runId"]!=u["projectTask"]["runId"]||
        !u["sessionId"].is_null()&&!u["sessionId"].is_string()||
        !text(&u["sessionId"]).is_empty()&&t["lastSessionId"]!=u["sessionId"]{return Err(FROZEN)}
    Ok(json!({"id":u["id"],"expectedSessionId":u["sessionId"],"expectedStartedAt":u["startedAt"]}))
}

#[test]
fn project_owned_terminal_rejects_ambiguous_protected_or_reused_handles(){
    let run="7eb29b12-75b8-4a0b-9e0f-8092d86c08a4";
    let task=json!({"id":"c","lastSessionId":"s","lastRun":{"termId":"7","runId":run,"agent":"codex","startedAt":9}});
    let p=json!({"id":"a","termIds":["7"],"tasks":[task]});
    let row=json!({"id":"7","agent":"codex","sessionId":"s","startedAt":9,
        "projectTask":{"projectId":"a","taskId":"c","runId":run}});
    let data=json!({"projects":[p]});
    assert_eq!(permit(&data,&p,&row).unwrap()["expectedSessionId"],"s");
    for k in ["operator","research","retiring","remoteRun","appSession","sessionId","agent","startedAt"]{
        let mut other=row.clone();
        other[k]=json!(true);
        assert!(permit(&data,&p,&other).is_err(),"{k}");
    }
    let other=json!({"projects":[p,{"id":"b","termIds":["7"]}]});
    assert!(permit(&other,&p,&row).is_err());
}

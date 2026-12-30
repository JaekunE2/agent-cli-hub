use super::*;
#[test]
fn remote_rows_are_bounded_and_omit_local_data(){
    let now=1_800_000_000_000i64;
    let mut data=json!({"schedules":[{"id":"s","name":"job"},{"id":"x","state":"archived"}],"runs":[]});
    let runs=data["runs"].as_array_mut().unwrap();
    for i in 0..502{
        runs.push(json!({"id":i,"scheduleId":"s","status":"done","createdAt":now-i,
            "sessionId":"private-1","targetSnapshot":{"appId":"private-2","actionLabel":"test","cwd":"private-3"}}))
    }
    runs.push(json!({"scheduleId":"x","createdAt":now,"status":"private-4"}));
    runs.push(json!({"scheduleId":"s","createdAt":now+1,"status":"private-5"}));
    let out=build(&data,false,now);
    assert_eq!(rows(&out["rows"]).len(),500);
    assert_eq!(out["limited"],true);
    assert_eq!(out["rows"][499]["run"],499);
    assert!(!out.to_string().contains("private-"));
    assert_eq!(stamp(&json!("2026-01-01T00:00:01Z")),Some(1767225601000));
}


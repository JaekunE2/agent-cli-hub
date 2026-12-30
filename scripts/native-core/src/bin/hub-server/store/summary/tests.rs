use super::*;
#[test]
fn repeat_excludes_schedules_duplicates_private_inputs_and_gpu(){
    let mut apps=json!({"apps":[{"id":"calc","name":"Calculate","actions":[
        {"id":"run","kind":"command","label":"Count","cmd":"private-command"}]}]});
    let mut history=json!({"calc":[]});
    let range=1..=100;
    let mut data=json!({"runs":[{"id":"run-queued"}],"schedules":[]});
    for id in ["run-1","run-1","run-2","run-queued",&"c".repeat(64)]{
        history["calc"].as_array_mut().unwrap().push(json!({"runId":id,"actionId":"run","status":"ok","finishedAt":99,"stdout":"private-output"}))
    }
    let mut list=vec![];
    let hits=collect(&data,&range,&mut |r|list.push(r),&apps,&history);
    assert_eq!(list.len(),3);
    assert!(!json!([list,hits]).to_string().contains("private-"));
    if jiff::tz::TimeZone::try_system().ok().is_some_and(|z|z.iana_name().is_some()){
        assert_eq!(hits[0]["count"],3);
        assert_eq!(hits[0]["last"],99);
    }
    data["schedules"]=json!([{"state":"paused","target":{"appId":"calc","actionId":"run"}}]);
    assert!(collect(&data,&range,&mut |_|{},&apps,&history).is_empty());
    data["schedules"][0]["state"]="archived".into();
    apps["apps"][0]["actions"][0]["useGpuQueue"]=true.into();
    assert!(collect(&data,&range,&mut |_|{},&apps,&history).is_empty())
}


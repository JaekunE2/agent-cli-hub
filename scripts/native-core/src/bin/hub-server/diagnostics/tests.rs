use super::*;
#[test]
fn first_and_rollup_are_bounded(){
    let mut groups=groups::Groups::default();
    assert_eq!(groups.add("http-request","HTTP_500",10).len(),1);
    for at in 11..5011{assert!(groups.add("http-request","HTTP_500",at).is_empty())}
    assert_eq!(groups.last["count"],5001);
    assert!(groups.flush(60009,false).is_empty());
    let records=groups.add("http-request","HTTP_500",60010);
    assert_eq!(records.len(),2);
    assert_eq!(records[0]["count"],5001);
    assert_eq!(records[1]["count"],1);
    assert!(groups.flush(60012,true).is_empty());
}
#[test]
fn rotation_preserves_previous_and_rejects_shared_log(){
    let temp=tempfile::tempdir().unwrap();
    let path=temp.path().join("server.log");
    std::fs::File::create(&path).unwrap().set_len(8388608).unwrap();
    let line=json!({"at":1725,"count":2});
    file::append(&path,&[line.clone()]).unwrap();
    let prev=temp.path().join("server.log.previous.log");
    assert_eq!(prev.metadata().unwrap().len(),8388608);
    let saved=std::fs::read_to_string(&path).unwrap();
    assert_eq!(saved.trim(),line.to_string());
    std::fs::hard_link(&path,temp.path().join("copy")).unwrap();
    assert!(file::append(&path,&[line]).is_none());
    assert_eq!(std::fs::read_to_string(&path).unwrap(),saved);
}

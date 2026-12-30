use super::*;
#[test]
fn subagent_count_ignores_previous_attempt_and_terminal_links(){
    let v=|s,e,tool,daemon|json!({"startedAt":s,"finishedAt":e,"tool":tool,"daemon":daemon,
        "status":if e==0{"running"}else{"done"}});
    let items=[v(1,90,"spawn_agent",false),v(10,20,"Task",false),v(13,22,"terminal",false),
        v(11,30,"swarm",false),v(12,60,"invoke_subagent",true),v(20,28,"Agent",false),
        json!({"startedAt":27,"status":"running","tool":"spawn_agent"}),v(60,65,"Agent",false)];
    let list=items.iter().filter_map(spawn).collect::<Vec<_>>();
    assert_eq!(summary(&list,10,50),Some(json!({"observed":4,"active":1,"done":3,"peak":3})));
    assert!(summary(&list,40,50).is_none());
}

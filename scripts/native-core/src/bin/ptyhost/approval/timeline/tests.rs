use super::*;
#[test]
fn terminal_timeline_tracks_only_observed_changes(){
    let lines=|s:&str|s.lines().map(str::to_owned).collect::<Vec<_>>();
    let before=settings(&lines("gpt-5.3 high · workspace-write · C:/hidden"),"codex");
    assert_eq!(before,json!({"model":"gpt-5.3","effort":"high","mode":"workspace-write"}));
    let after=settings(&lines("Model changed to gpt-5.4\nEffort changed to medium"),"codex");
    assert_eq!(after,json!({"model":"gpt-5.4","effort":"medium"}));
    assert_eq!(settings(&lines("Gemini 4 Neon · high"),"agy")["model"],"gemini-4-neon-high");
    assert_eq!(settings(&lines("Please use gpt-5.2 · full access"),"codex"),json!({}));
    let mut m=Monitor::default();
    let sid=json!("local");
    m.update(&sid,&before,None,1);
    assert!(m.recent.is_empty());
    let menu=selected(&lines("Private question?\n1. one\n› 2. two\nEnter to select"),"selection");
    m.update(&sid,&after,menu,1);
    m.update(&sid,&after,menu,1);
    m.accept("\r");
    assert_eq!(m.recent.len(),2);
    assert_eq!(m.recent[1]["text"],"2개 항목 중 2번 선택");
    assert!(!json!(m.recent).to_string().contains("Private"));
    m.update(&json!("unrelated"),&after,None,1);
    assert!(m.recent.is_empty());
}

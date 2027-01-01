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

fn screen(agent:&str,s:&str)->V{
    settings(&s.lines().map(str::to_owned).collect::<Vec<_>>(),agent)
}

#[test]
fn reads_provider_footers_and_confirmations(){
    for (agent,line,model,effort) in [
        ("codex","? for shortcuts · GPT-6.3-Astra persistent · 75% left","gpt-6.3-astra","persistent"),
        ("codex",r"GPT-6.2-Sol minimal · D:\repo","gpt-6.2-sol","minimal"),
        ("codex",r"GPT-6.3 Astra max fast · D:\repo","gpt-6.3-astra","max"),
        ("codex",r"GPT-6.2 Sol high · D:\repo","gpt-6.2-sol","high"),
        ("codex","│ model: gpt-6.3-astra max   /model to change │","gpt-6.3-astra","max"),
        ("claude","⎿ Set model to sonnet (claude-sonnet-4-6) · high effort","claude-sonnet-4-6","high"),
        ("agy","esc to cancel       Gemini 4 Carbon · medium","gemini-4-carbon-medium","medium"),
    ]{
        assert_eq!(screen(agent,line),json!({"model":model,"effort":effort}),"{line}");
    }
    assert_eq!(screen("agy","? for shortcuts   Orchestrator (Carbon)")["model"],"gemini-pro-orchestrator");
    assert_eq!(screen("claude","Set model to Default (recommended)")["model"],"");
}

#[test]
fn ignores_echoes_and_preserves_only_matching_effort(){
    for line in ["› gpt-5.4 high · full access","gpt-5.4 high · example text",
        "● Model changed to gpt-5.4","gpt-5.4 high","model: gpt-5.4","Opus 4.6 · high","gpt-5.4 high · full access\n› "]{
        assert_eq!(screen("codex",line),json!({}),"{line}");
    }
    assert_eq!(screen("agy","gpt-6.3-astra"),json!({}));
    let sid=json!("local");
    let mut m=Monitor::default();
    let mut row=json!({"sessionId":sid,"model":"gpt-5.3","effort":"low"});
    for (s,expected) in [("gpt-5.3 high · full access","high"),("gpt-5.3 · full access","high"),
        ("Effort changed to high\nModel changed to gpt-5.4",""),("› gpt-5.3","")]{
        m.update(&sid,&screen("codex",s),None,1);
        m.decorate(&mut row);
        assert_eq!(row["effort"],expected,"{s}");
    }
    assert_eq!(row["model"],"gpt-5.4");
    assert!(row["modelObserved"]==true&&row["effortObserved"]==true);
    let mut fresh=Monitor::default();
    let mut launch=json!({"sessionId":sid,"model":"gpt-5","effort":"low"});
    fresh.update(&sid,&screen("codex","Model changed to gpt-5.3"),None,1);
    fresh.decorate(&mut launch);
    assert_eq!(launch["modelObserved"],true);
    assert_eq!(launch["effort"],"");
    assert!(launch["effortObserved"].is_null());
}

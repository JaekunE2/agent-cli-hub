use super::*;
fn view(agent:&str,screen:&str)->Frame{
    let lines=screen.lines().map(String::from).collect::<Vec<_>>();
    frame::scan(&lines,"check report",agent)
}
#[test]
fn immediate_action_requires_a_unique_matching_queue_item(){
    let msg="Review the second browser fixture.";
    let evidence=|line:&str|frame::scan(&[line.to_owned(),"> ".into()],msg,"agy").flush;
    assert!(evidence("▸ /plan Review the second browser... (Alt + M to send immediately)"));
    assert!(evidence("▸ Review the second browser… (alt+m to send immediately)"));
    assert!(!evidence("▸ Review... (alt+m to send immediately)"));
    assert!(!evidence("▸ Review the second browser…"));
    assert!(!evidence("▸ entirely unrelated text (alt+m to send immediately)"));
    let many=view("agy","▸ another\n▸ check report (alt+m to send immediately)\n>");
    assert!(!many.flush);
    assert!(view("agy","Queued: check report\nalt+m to send immediately").flush);
    assert!(view("agy","> check report\nThinking...\nRunning tool read_file").working);
    assert!(view("claude","Queued: check report\nPress up to edit").edit);
    assert!(!view("claude","Queued: another\nPress up to edit").edit);
}
#[test]
fn queued_badges_must_match_the_whole_message(){
    let codex=view("codex","• Queued follow-up inputs\n · check\n report\n ↳ check report 2\n› ");
    assert_eq!(codex.queued,1);
    assert_eq!(view("claude","❯ \nQueued: check report").queued,1);
    assert_eq!(view("codex","• check report\n›").queued,0);
    let agy=view("agy","▸ /plan check report (alt+m to send immediately)\n> ");
    assert!(agy.flush&&agy.queued==1);
    let other=view("agy","▸ check report\n▸ another (alt+m to send immediately)\n> ");
    assert!(!other.flush);
}
#[test]
fn require_real_spinner_after_user_echo_before_empty_input(){
    let start="› check report [Hub SMART aaaaaaaaaaaaaaaaaaaaaaaa]\n◦ Working (1m 2s • esc to interrupt)\n› ";
    assert!(view("codex",start).working);
    assert!(!view("codex",&start.replace("check report","report")).working);
    assert!(!view("codex",&start.replace("◦ Working","• Summary")).working);
    assert!(view("codex","› check report").draft);
}


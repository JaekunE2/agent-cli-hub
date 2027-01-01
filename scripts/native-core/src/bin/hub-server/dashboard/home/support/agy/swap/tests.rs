use super::*;

#[test]
fn agy_swap_profiles_and_limits(){
    let a="● [2] [A] One <account@example.test> (Active)";
    let b="○ [3] Two <second@example.test>";
    let sample=format!("\x1b[34m{a}\x1b[0m\n↳ Status: [Pro] OK\n↳ Gemini Models\n5-Hour: [=====] 81.3% remaining · resets in 2h 8m (10:20)\nWeekly: 50% remaining\n{b}\nGroup B\nWeekly: 0% remaining");
    let rows=list::parse(&sample).unwrap();
    assert_eq!(rows.len(),2);
    assert_eq!(rows[0]["id"],"agyswap:account@example.test");
    assert_eq!(rows[0]["plan"],"Pro");
    assert_eq!(rows[0]["groups"][0]["fiveH"],18.7);
    assert_eq!(rows[0]["groups"][0]["fiveHReset"],"2h 8m");
    assert!(rows[0]["groups"][0]["fiveHResetAt"].is_string());
    assert_eq!(rows[1]["groups"][0]["weekly"],100.);
    assert!(list::parse(&format!("{a}\n{a}")).is_none());
    assert!(list::parse(&format!("{a}\n{}",b.replace('○',"*"))).is_none());
}

#[test]
fn agy_swap_partial_limits_keep_managed_profiles(){
    let mut accounts=list::parse("MANAGED ACCOUNTS\n○ [1] [AA] Alpha User <alpha@example.test>\n\
        ● [2] [BB] Beta <beta@example.test> (active)\n↳ Gemini Models\nWeekly: 10% remaining").unwrap();
    let limits=list::parse("● [2] Old <ALPHA@EXAMPLE.TEST> (Active)\n↳ Status: [Google AI Pro] Ready\n\
        ↳ Gemini Models\nWeekly: [██████▉░░░░░]  56.77% remaining · resets in 6d 10h 39m (Sun 29 Nov 09:00 +0900)").unwrap();
    list::apply_limits(&mut accounts,&limits);
    assert_eq!(accounts.len(),2);
    let a=&accounts[0];
    assert_eq!(a["id"],"agyswap:alpha@example.test");
    assert_eq!(a["name"],"Alpha User");
    assert_eq!(a["slot"],1);
    assert_eq!(a["active"],false);
    assert_eq!(a["plan"],"Google AI Pro");
    assert_eq!(a["statusText"],"Ready");
    assert_eq!(a["groups"][0]["weeklyRem"],56.8);
    assert!(a.get("error").is_none());
    assert_eq!(accounts[1]["active"],true);
    assert_eq!(accounts[1]["groups"][0]["weeklyRem"],10.);
    assert!(accounts[1]["error"].is_string());
}

#[test]
fn agy_swap_missing_limits_never_restore_deleted_profiles(){
    for raw in ["","● [1] Removed <removed@example.test>\nGemini\nWeekly: 40% remaining",
        "● [1] Kept <kept@example.test>\n↳ Status: [Pro] Unavailable"]{
        let limits=list::parse(raw).unwrap();
        let mut accounts=list::parse("● [1] Kept <kept@example.test>").unwrap();
        list::apply_limits(&mut accounts,&limits);
        assert_eq!(accounts.len(),1);
        assert_eq!(accounts[0]["email"],"kept@example.test");
        assert!(accounts[0]["error"].is_string());
        assert_eq!(accounts[0]["groups"],json!([]));
        let mut empty=list::parse("MANAGED ACCOUNTS\n").unwrap();
        list::apply_limits(&mut empty,&limits);
        assert!(empty.is_empty());
    }
}

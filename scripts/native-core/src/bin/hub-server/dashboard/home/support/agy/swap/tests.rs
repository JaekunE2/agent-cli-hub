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

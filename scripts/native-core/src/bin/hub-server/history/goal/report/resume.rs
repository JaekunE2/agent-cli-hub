use super::*;
impl Report{
    pub fn resume(book:&V,source:&str,at:i64)->Option<Self>{
        let old=book["recent"].as_array()?.iter().find(|r|
            r["channel"]=="structured"&&r["agent"]=="codex"&&r["source"]==source&&
            r["status"]=="waiting"&&r["endedAt"].is_null()&&r["waitingSince"].as_i64().is_some_and(|n|n<=at))?;
        let key=old["requestId"].as_str()?;
        if key.len()!=24||!key.bytes().all(|b|b.is_ascii_hexdigit())||!old["history"].is_array()||!old["waits"].is_array(){return None}
        let mut report=Self::default();
        report.state.row=old.clone();
        report.waiting(false,at);
        let _=report.snapshot(at);
        Some(report)
    }
}
#[test]
fn continue_question_keeps_the_original_report(){
    let mut report=Report::new("aaaaaaaaaaaaaaaaaaaaaaaa","codex","structured","turn",1);
    report.report("[[HUB_PROGRESS|aaaaaaaaaaaaaaaaaaaaaaaa|25|[Build] 진행]]",2);
    report.finish("","waiting",3);
    let book=json!({"recent":[report.value()]});
    assert!(Report::resume(&book,"other",4).is_none());
    let mut r=Report::resume(&book,"turn",6).unwrap();
    assert_eq!(r.value()["status"],"running");
    assert_eq!(r.value()["waits"][0]["end"],6);
    assert_eq!(r.value()["percent"],25);
    r.tool("cmd","running",7);
    r.tool("cmd","running",8);
    r.tool("cmd","done",9);
    r.finish("reply","done",10);
    assert_eq!(r.value()["reason"],"checks");
}


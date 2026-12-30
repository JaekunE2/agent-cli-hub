use super::*;
#[test]
fn collect_only_visible_deduplicated_questions(){
    let mut doc=json!({"id":"chat-sample","agent":"codex","messages":[]});
    let item=json!({"id":"item","questions":[{"title":"pick","options":["one","two"]},{"secret":true,"title":"private"}]});
    append(&mut doc,&item,"");
    append(&mut doc,&item,"");
    assert_eq!(rows(&doc["pendingQuestions"]).len(),1);
    assert_eq!(display(&doc).unwrap()["suggestions"][1]["value"],"two");
    let req=json!({"action":"answer","promptId":"codex-question:item:0","value":"one"});
    assert!(apply(&mut doc,&req,true).is_err());
    assert!(apply(&mut doc,&req,false).unwrap());
    assert!(answered(&doc,&req));
    append(&mut doc,&item,"");
    assert!(display(&doc).is_none());
    assert!(!doc.to_string().contains("private"));
}

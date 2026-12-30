use super::*;
#[test]
fn delivery_retries_group_only_same_scoped_request(){
    let make=|id:&str,agent:&str,channel:&str,status:&str|json!({
        "requestId":id,"agent":agent,"channel":channel,"source":"secret-route","status":status,
        "usage":{"tokens":12,"usd":0.4,"account":"secret-account"}});
    let mut first=make("e","codex","terminal","running");
    first["candidate"]=json!("secret-candidate");
    let book=json!({"enabled":true,"currentId":"e","recent":[first,make("d","claude","terminal","failed"),
        make("c","codex","terminal","failed"),make("b","codex","direct","failed"),make("a","codex","terminal","failed")]});
    let view=summary("x",book,None,0);
    let rows=view["recent"].as_array().unwrap();
    assert_eq!(rows.len(),3);
    let prior=&rows[0]["previousAttempts"];
    assert_eq!(prior[0]["requestId"],"a");
    assert_eq!(prior[1]["requestId"],"c");
    assert_eq!(prior[0]["usage"]["tokens"],12);
    assert_eq!(rows[0]["confirming"],true);
    assert!(!view.to_string().contains("secret-"));
}
#[test]
fn only_new_reports_supersede_delivery_error(){
    let mut book=json!({"enabled":true,"currentId":"e","recent":[
        {"requestId":"e","agent":"codex","channel":"terminal","reason":"delivery","status":"failed","endedAt":30},
        {"requestId":"d","agent":"codex","channel":"terminal","status":"running","history":[{"at":29}]}]});
    assert_eq!(summary("x",book.clone(),None,0)["currentId"],"e");
    book["recent"][1]["history"][0]["at"]=json!(31);
    assert_eq!(summary("x",book,None,0)["currentId"],"d");
}


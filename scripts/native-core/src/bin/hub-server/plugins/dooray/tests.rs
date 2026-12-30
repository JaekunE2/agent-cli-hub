use super::*;
#[test]
fn no_foreign_endpoint_or_private_events(){
    for invalid in ["http://hub.dooray.com","https://dooray.com.invalid","https://x.dooray.com/api?key=a","https://127.0.0.1","https://u@x.dooray.com"]{
        assert!(source::url(invalid).is_err())
    }
    let cfg=json!({"base":"https://demo.dooray.com","me":"태희","calendars":{"team":"all","work":"mine"}});
    let mut data=json!({"calendars":[{"name":"team","id":1},{"name":"work","id":2}],"events":[]});
    for (idx,(cal,title)) in [(1,"[민수] 외근"),(1,"[회의실] 회의"),(1,"[회의실] 회의 (본관)"),
        (2,"[태희] 참석"),(2,"다른 일정"),(3,"미선택 일정")].iter().enumerate(){
        data["events"].as_array_mut().unwrap().push(json!({"id":idx,"calendarId":cal,"subject":title,"startedAt":"2026-01-01T10:30:00"}));
    }
    let got=parse::events(&cfg,&data).unwrap();
    assert_eq!(rows(&got["events"]).len(),2);
    assert_eq!(got["events"][0]["title"],"[회의실] 회의");
    assert_eq!(got["events"][1]["time"],"10:30");
}

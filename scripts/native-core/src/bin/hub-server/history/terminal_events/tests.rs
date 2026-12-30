use super::*;
#[test]
fn terminal_event_sidecar_preserves_edit_positions(){
    let mut page=json!({"base":0,"total":2,"messages":[
        {"role":"user","text":"first","ts":"2026-01-01T00:00:00Z"},
        {"role":"assistant","text":"second","ts":"2026-01-01T00:00:10Z"}
    ]});
    let at=time(&page["messages"][0]["ts"]).unwrap();
    let rows=vec![json!({"at":at+2000,"kind":"selection","text":"2번 선택"}),
        json!({"at":at+11000,"kind":"setting","text":"추론 high"})];
    attach(&mut page,&rows);
    assert_eq!(page["total"],2);
    assert_eq!(page["messages"][1]["text"],"second");
    assert_eq!(page["messages"][0]["terminalEvents"][0],rows[0]);
    assert_eq!(page["messages"][1]["terminalEvents"][0],rows[1]);
}

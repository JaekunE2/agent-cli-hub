use super::*;
pub(super) fn apply(messages:&mut[V]){
    use std::sync::LazyLock;
    static RE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"(?i)^(?:(?:\[Hub 참조 세션\] t:|\[Agent CLI Hub 세션 연동\].*\(t:)([0-9]+)\b|\[t:([0-9]+)\](?:\s|$)|@t:([0-9]+)(?:\s|$))"
    ).unwrap());
    let mut target=String::new();
    for m in messages{
        if m["from"]=="dot"{
            m["hubTarget"]=if m["unsolicited"]==true{V::from("")}else{V::from(target.clone())};
            continue
        }
        target.clear();
        if m["from"]!="user"{continue}
        let first=text(&m["text"]).lines().next().unwrap_or("").trim();
        if let Some(caps)=RE.captures(first){
            if let Some(n)=caps.iter().skip(1).flatten().next(){target=format!("t:{}",n.as_str())}
        }
    }
}
#[test]
fn only_user_first_line_can_bind_the_next_reply(){
    let mut v=json!([{"from":"user","text":"[Hub 참조 세션] t:42 · title"},
        {"from":"dot","text":"@t:8 prompt"},{"from":"dot","text":"news","unsolicited":true},
        {"from":"user","text":"quoted\n[t:2]"},{"from":"dot","text":"[t:3] text"},
        {"from":"user","text":"@t:5 command"},{"from":"dot"}]);
    apply(v.as_array_mut().unwrap());
    assert_eq!(v[1]["hubTarget"],"t:42");
    assert_eq!(v[2]["hubTarget"],"");
    assert_eq!(v[4]["hubTarget"],"");
    assert_eq!(v[6]["hubTarget"],"t:5")
}

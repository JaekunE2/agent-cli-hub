use super::*;
// A verified PTY handoff can import its pre-binding history without overwriting newer settings.
pub(super) fn attach(dir:&Path,book:&mut V,term:&str,start:u64)->bool{
    if term.is_empty()||term.len()>32||start==0{return false}
    let key=format!("pty:{term}:{start}");
    let path=dir.join(format!("{}.json",digest(key.as_bytes())));
    let Some(Some(raw))=bytes(&path)else{return false};
    let Ok(old)=serde_json::from_slice::<V>(&raw)else{return false};
    if old["key"]!=key||old["termId"]!=term{return false}
    merge(book,&old)
}
fn merge(book:&mut V,old:&V)->bool{
    let Some(rows)=old["recent"].as_array()else{return false};
    let Some(to)=book["recent"].as_array_mut()else{return false};
    let before=to.len();
    for row in rows{
        let Some(key)=row["requestId"].as_str()else{continue};
        if key.len()!=24||!key.bytes().all(|c|c.is_ascii_hexdigit())||row["channel"]!="terminal"||
            row["startedAt"].as_i64().is_none()||!row["history"].is_array()||to.iter().any(|r|r["requestId"]==key){continue}
        to.push(row.clone())
    }
    if to.len()==before{return false}
    to.sort_by_key(|r|std::cmp::Reverse(r["startedAt"].as_i64().unwrap_or(0)));
    let newest=to[0]["requestId"].clone();
    book["currentId"]=newest;
    if let Some(t)=old["timings"].as_array(){
        if !book["timings"].is_array(){book["timings"]=json!([])}
        book["timings"].as_array_mut().unwrap().extend(t.iter().take(21).cloned())
    }
    true
}
#[test]
fn verified_history_is_linked_once_without_clobbering_the_destination(){
    let make=|k:&str,n:i64,c:&str|json!({"requestId":k.repeat(24),"startedAt":n,"channel":c,"history":[]});
    let mut b=json!({"enabled":false,"recent":[make("a",40,"terminal")]});
    let old=json!({"enabled":true,"recent":[make("b",30,"terminal"),make("c",41,"direct"),make("a",60,"terminal")]});
    assert!(merge(&mut b,&old));
    assert!(!merge(&mut b,&old));
    assert_eq!(b["currentId"],"a".repeat(24));
    assert_eq!(b["enabled"],false);
    assert_eq!(b["recent"].as_array().unwrap().len(),2);
}

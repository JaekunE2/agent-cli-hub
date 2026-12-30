use super::*;

// For compact polls compare only queue IDs. Titles, long inputs and tool traces
// stay in the live job until a client explicitly needs that list again.
pub(super) fn same_queue(c:&V,key:&str)->bool{
    let list=rows(&c["queue"]);
    if list.is_empty(){return key.is_empty()}
    key.split(',').eq(list.iter().map(|m|text(&m["id"])))
}
pub(super) fn append(c:&V,state:Option<&runtime::Live>,v:&mut V,folders:bool,tools:bool,queue:bool){
    if folders{v["workspaceDirs"]=json!(rows(&c["workspaceDirs"]))}
    if tools{v["tools"]=json!(state.map_or(&[][..],|s|s.tools.as_slice()))}
    if queue{
        v["queue"]=V::Array(rows(&c["queue"]).iter().map(|m|json!({"id":m["id"],"text":m["text"]})).collect())
    }
}
#[test]
fn omit_unchanged_lists_but_clear_old_client_data(){
    let c=json!({"agent":"local","status":"done","messages":[],"workspaceDirs":["test"],"settingsRevision":5,
        "queue":[{"id":"a","text":"same","secret":"hidden"},{"id":"b","text":"second"}]});
    let mut q=Params::from([("after","0"),("offset","0"),("status","done"),("compact","1"),
        ("settingsRevision","5"),("queue","a,b")].map(|(k,v)|(k.into(),v.into())));
    let unchanged=make(&c,None,&q);
    assert_eq!(unchanged["changed"],false);
    for k in ["queue","tools","workspaceDirs"]{assert!(unchanged.get(k).is_none())}
    q.insert("queue".into(),"b,a".into());
    q.insert("toolSeq".into(),"4".into());
    q.insert("settingsRevision".into(),"3".into());
    let update=make(&c,None,&q);
    assert_eq!(update["changed"],true);
    assert_eq!(update["tools"],json!([]));
    assert_eq!(update["queue"][0],json!({"id":"a","text":"same"}));
    assert_eq!(update["workspaceDirs"],c["workspaceDirs"]);
    assert_eq!(make(&json!({}),None,&q)["queue"],json!([]));
}

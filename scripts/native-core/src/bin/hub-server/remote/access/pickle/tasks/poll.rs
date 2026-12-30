use super::*;
pub(in crate::remote::access::pickle) fn due(t:&V)->bool{
    let last=rows(&t["messages"]).iter().rev().map(|m|text(&m["from"])).find(|m|matches!(*m,"me"|"gpt"|"pickle"));
    matches!(text(&t["status"]),"open"|"doing")||t["status"]!="dropped"&&matches!(last,Some("me"|"gpt"))
}
pub(in crate::remote::access::pickle) fn view(t:&V)->V{
    let mut history=vec![];
    for m in rows(&t["messages"]){
        let from=match text(&m["from"]){"me"=>"user","pickle-act"=>"pickle",v=>v};
        let mut msg=json!({"at":m["at"],"from":from});
        for k in ["text","status"]{if m[k].is_string(){msg[k]=m[k].clone()}}
        history.push(msg)
    }
    json!({"id":t["id"],"title":t["title"],"status":t["status"],"created":t["createdAt"],
        "updated":t["updatedAt"],"started_by":if t["origin"]=="pickle"{"pickle"}else{"user"},
        "request":t["text"],"messages":history})
}
pub(in crate::remote::access::pickle) fn interval(db:&V,base:&str)->u32{
    if db["fastPoll"].is_object(){30}else if reqwest::Url::parse(base).is_ok_and(|u|u.scheme()=="https"&&u.port().is_none()){300}else{3600}
}
pub(in crate::remote::access::pickle) fn visit(kind:&str,base:&str,all:bool)->Result<(V,u32)>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let f=file("tasks.json")?;
    let mut db=get()?;
    if db["fastPoll"].is_object()&&!all&&now().saturating_sub(db["fastPoll"]["last"].as_u64().unwrap_or(0))>=30000{
        let n=db["fastPoll"]["idle"].as_u64().unwrap_or(0)+u64::from(db["fastPoll"]["last"].is_number());
        if n>=3{db.as_object_mut().unwrap().remove("fastPoll");}
        else{db["fastPoll"]=json!({"idle":n,"last":now()})}
    }
    let t=iso();
    db["visits"][kind]=t.clone().into();db["visits"]["last"]=t.into();
    f.save(&db)?;
    let seconds=interval(&db,base);
    Ok((db,seconds))
}

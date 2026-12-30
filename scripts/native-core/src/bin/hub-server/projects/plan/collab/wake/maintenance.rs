use super::*;
const FILE:&str="data/project-collab.json";
pub(in crate::projects) fn refresh(h:&Hub){
    let Some(data)=crate::history::policy::load(FILE)else{return};
    for (id,v) in data["projects"].as_object().into_iter().flatten(){
        if v["team"]["since"].is_u64()&&valid(id){start(h,id)}
    }
}
// A final response must not move this task into review before a peer's reply is processed.
pub(in crate::projects) fn pending(t:&V)->bool{
    let id=&t["projectTask"]["projectId"];
    let row=json!({"sessionId":t["sessionId"],"agent":t["agent"],"taskId":t["projectTask"]["taskId"],
        "termId":t["id"],"startedAt":t["startedAt"]});
    let Some(data)=crate::history::policy::load(FILE)else{return false};
    let b=&data["projects"][text(id)];
    let team=&b["team"];
    let sub=if team["since"].is_u64(){
        team["sessions"].get(key(&row)).cloned().unwrap_or_else(||json!({"since":team["since"]}))
    }else{
        let Ok(subs)=SUBS.lock()else{return false};
        let Some(entry)=subs.get(&identity(id,&row))else{return false};
        entry.clone()
    };
    if sub["muted"]==true{return false}
    let at=now();
    let done=rows(&sub["done"]);
    sub["pending"]==true||rows(&b["messages"]).iter().any(|m|{
        if m["expiresAt"].as_u64().is_some_and(|expiry|expiry>0&&expiry<at){return false}
        if m["sessionMeeting"]==true&&m["kind"]=="question"&&threads::pending(m)&&
            m["createdAt"].as_u64()>sub["since"].as_u64()&&
            (m["from"]["sessionId"]==row["sessionId"]||m["to"]["sessionId"]==row["sessionId"]){return true}
        done.len()<8&&!done.contains(&m["id"])&&deliver::eligible(m,&row,&sub)
    })
}

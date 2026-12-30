use super::*;
pub fn request(index:&HashMap<String,&V>,b:&V,manual:bool,now:u64)->Result<V,u16>{
    if !b.is_object(){return Err(400)}
    let at=match ts(&b["at"]){0=>now,v=>v.min(now)};
    if manual{
        let id=id(b);
        let t=*index.get(&id).ok_or(409u16)?;
        if !completed(t)||t["startedAt"]!=b["startedAt"]||sid(t)!=sid(b)||done(t)!=ts(&b["doneAt"]){
            return Err(409)
        }
        return Ok(json!({"id":id,"sessionId":sid(t),"manual":done(t),"startedAt":t["startedAt"]}))
    }
    let batch=b.get("items").is_some();
    if !batch&&b["all"]==true{return Ok(json!({"all":true,"at":at}))}
    let rows=if batch{
        b["items"].as_array().filter(|a|!a.is_empty()&&a.len()<=index.len()).ok_or(400u16)?.as_slice()
    }else{std::slice::from_ref(b)};
    let mut seen=HashSet::new();
    let mut items=vec![];
    for r in rows{
        let id=id(r);
        let session=sid(r).trim();
        let stamp=ts(&r["doneAt"]);
        if id.len()>32||!id.bytes().all(|b|b.is_ascii_digit())||!seen.insert(id.clone())||
            id.is_empty()&&(batch||session.is_empty())||!session.is_empty()&&!valid(session)||
            batch&&(stamp==0||ts(&r["startedAt"])==0){return Err(400)}
        let mut item=json!({"id":id,"sessionId":session,"at":at});
        if !r["startedAt"].is_null()||!r["doneAt"].is_null(){
            let t=*index.get(&id).ok_or(409u16)?;
            if !t["exited"].is_null()||t["startedAt"]!=r["startedAt"]||sid(t)!=session{return Err(409)}
            item["startedAt"]=t["startedAt"].clone();
            if !r["doneAt"].is_null(){
                if done(t)!=stamp||stamp==0||stamp<=ts(&t["lastInputAt"]){return Err(409)}
                item["doneAt"]=json!(stamp);
                item["at"]=json!(stamp);
            }
        }else if !id.is_empty()&&!session.is_empty()&&index.get(&id).is_some_and(|t|sid(t)!=session){
            return Err(409)
        }
        items.push(item)
    }
    Ok(if batch{json!({"items":items})}else{items.pop().unwrap()})
}

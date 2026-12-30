use super::*;
mod claude;
pub(super) mod agy;
pub(super) fn list_jobs(q:&Params,sid:&str,history:Activity,parent:Option<&V>,terms:&[V],
    rules:&policy::Policy,scope:&str,detail:bool,remote:bool)->Result<V>{
    let hidden=|s:&V|rules.hidden.contains(text(s));
    let mut items=history.tasks.into_iter().filter(|r|!hidden(&r["targetSessionId"])).collect::<Vec<_>>();
    if let Some(p)=parent{
        for t in terms{
            if t["parentStartedAt"].is_number()&&t["parentStartedAt"]!=p["startedAt"]||
                t["parentTermId"]!=p["id"]||t["id"]==p["id"]||hidden(&t["sessionId"])||
                t["startedAt"].as_i64().unwrap_or(0)<p["startedAt"].as_i64().unwrap_or(0){continue}
            let live=t["exited"].is_null();
            let sid=text(&t["sessionId"]);
            let existing=items.iter().position(|r|!sid.is_empty()&&r["targetSessionId"]==sid);
            let row=if let Some(i)=existing{&mut items[i]}else{
                let key=format!("term:{}",text(&t["id"]));
                items.push(json!({"id":key,"agent":t["agent"],"name":t["title"],
                    "tool":"terminal","startedAt":t["startedAt"],"targetSessionId":sid}));
                items.last_mut().unwrap()
            };
            row["targetTermId"]=t["id"].clone();
            row["targetStartedAt"]=t["startedAt"].clone();
            row["status"]=json!(if live{"running"}else if t["exited"]==0{"done"}else{"stopped"});
        }
    }
    if detail{
        if q.contains_key("logPath"){return Err(INVALID)}
        let r=items.iter().find(|r|r["id"]==param(q,"id")).ok_or(MISSING)?;
        let events=if r["agent"]=="claude"&&!r["targetSessionId"].is_string(){
            claude::read(&items,r,sid,remote).unwrap_or_default()
        }else{vec![]};
        return detail::view(q,r,scope,remote,events)
    }
    for r in &mut items{
        if let Some(m)=r.as_object_mut(){for k in ["prompt","lastMessage","_path","_child"]{m.remove(k);}}
        if remote{
            for k in ["name","description"]{
                if r[k].is_string(){r[k]=json!(detail::clean(text(&r[k])))}
            }
        }
    }
    if param(q,"rows").is_empty(){return Ok(V::Array(items))}
    let mut out=json!({"subagents":items});
    pack(scope,q,&mut out,"subagents");
    if out["rowRevision"].is_string()&&out["rowRevision"]==out["rowBase"]{
        return Ok(json!({"unchanged":true,"rowRevision":out["rowRevision"]}))
    }
    Ok(out)
}
mod detail;

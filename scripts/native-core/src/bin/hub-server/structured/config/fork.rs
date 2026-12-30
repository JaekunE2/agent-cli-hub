use super::*;

pub fn branch(c: &V,b: &V) -> Result<(V,bool)> {
    delivery::revision(c,b)?;
    let index = b["index"].as_u64().ok_or(CONFLICT)? as usize;
    let source = rows(&c["messages"]).get(index).ok_or(CONFLICT)?;
    let replay = b["action"] == "fork-replay";
    if replay && source["role"] != "user" {return Err(bad("사용자 메시지를 선택하세요."))}
    let mut branch = json!({"isBranch":true,"parentSessionId":c["id"],
        "rootSessionId":c["branch"].get("rootSessionId").unwrap_or(&c["id"]),
        "parentTitle":c["title"],"atIndex":index});
    let mut doc = json!({"id":format!("chat-{}",uuid()?),"agent":"local","cwd":c["cwd"],
        "group":c["group"],"title":format!("분기 · {}",text(&c["title"]).chars().take(90).collect::<String>()),
        "messages":&rows(&c["messages"])[..index + usize::from(!replay)],"status":"idle","updatedAt":now()});
    for k in ["account","serverId","effort","workspaceDirs","projectReadOnly"] {
        if let Some(v) = c.get(k) {doc[k] = v.clone()}
    }
    if replay {
        branch["editedText"] = json!(text(&b["text"]).chars().take(140).collect::<String>());
        let item = delivery::prepare(&doc,&json!({"text":b["text"],"imagePaths":source["imagePaths"],"quote":source["quote"]}))?;
        delivery::start(&mut doc,item)?;
    }
    doc["branch"] = branch;
    disk::save_new(&doc)?;
    if crate::sessions::assign_chat(text(&doc["id"]),text(&doc["group"])).is_err(){doc["groupError"]=json!(IO.1)}
    Ok((doc,replay))
}

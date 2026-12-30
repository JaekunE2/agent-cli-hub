use super::*;

pub async fn read(scope: &Scope,args: V) -> Result<V> {
    let id = text(&args["id"]).to_ascii_lowercase();
    if id == scope.id || !scope.known.contains(&id) {return Err(BLOCKED)}
    let sid=id.clone();
    if spawn_blocking(move||crate::history::policy::archived().is_none_or(|v|v.contains(&sid)))
        .await.map_err(|_|IO)? {return Err(BLOCKED)}
    let count = args["count"].as_u64().unwrap_or(8).clamp(1,12) as usize;
    let at = args["at"].as_u64().map(|n|n as usize);
    let doc = if id.starts_with("chat-") {
        let lookup = id.clone();
        spawn_blocking(move|| {
            if crate::history::policy::read().ok_or(IO)?.hidden.contains(&lookup) {return Err(BLOCKED)}
            Ok(disk::load(&lookup)?.1)
        }).await.map_err(|_|IO)??
    } else {
        if scope.remote {return Err(BLOCKED)}
        let mut q = Params::from([("id".into(),id.clone()),("limit".into(),"40".into())]);
        if let Some(n) = at {q.insert("at".into(),n.to_string());}
        let (_,Json(reply)) = crate::history::serve(q,true,false).await;
        reply
    };
    if text(&doc["cwd"]) != scope.cwd {return Err(BLOCKED)}
    let base = num(&doc["base"]) as usize;
    let messages = rows(&doc["messages"]);
    let start = at.map_or(messages.len().saturating_sub(count),|n|n.saturating_sub(base+count/2));
    let list = messages.iter().enumerate().skip(start).take(count)
        .filter(|(_,m)|provider::usable(m))
        .map(|(i,m)|json!({"i":base+i,"role":m["role"],"text":text(&m["text"]).chars().take(1100).collect::<String>()}))
        .collect::<Vec<_>>();
    Ok(json!({"id":id,"agent":doc["agent"],"messages":list,
        "total":doc["total"].as_u64().unwrap_or(messages.len() as u64)}))
}

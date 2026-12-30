use super::*;
pub fn id(t:&V)->String{t.as_u64().map_or_else(||text(t).to_string(),|n|n.to_string())}

fn capture(t:&V,b:&V)->Option<V>{
    let term=id(&b["termId"]);
    if term.is_empty() || term!=id(&t["id"]) || !t["exited"].is_null() ||
        !b["expectedStartedAt"].is_u64() || b["expectedStartedAt"]!=t["startedAt"] ||
        text(&t["sessionId"])!=text(&b["sessionId"]) || text(&t["cwd"]).trim().is_empty() ||
        !matches!(text(&t["agent"]),"codex"|"claude"|"agy") ||
        t["operator"]==true || !t["research"].is_null() || !t["projectMerge"].is_null() ||
        t["needsInput"]==true || t["hibernation"]==true{return None}
    Some(json!({"termId":term,"sessionId":t["sessionId"],"expectedStartedAt":t["startedAt"],
        "agent":t["agent"],"account":t["account"]["id"],"cwd":t["cwd"],
        "projectTask":t["projectTask"],"appId":t["appId"]}))
}
pub async fn current(h:&Hub,b:&V)->Result<V>{
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|IO)?;
    let binding=terms.iter().find_map(|t|capture(t,b)).ok_or(CONFLICT)?;
    let scope=binding.clone();
    spawn_blocking(move||history::keys(&scope)).await.map_err(|_|IO)??;
    Ok(binding)
}
#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn cannot_rebind(){
        let t=json!({"id":5,"sessionId":"s","startedAt":10,"agent":"codex","cwd":"a",
            "account":{"id":"test"},"projectTask":{"taskId":"one"}});
        let b=json!({"termId":"5","sessionId":"s","expectedStartedAt":10});
        let bound=capture(&t,&b).unwrap();
        for (key,value) in [("agent",json!("agy")),("cwd",json!("b")),("account",json!({"id":"b"})),
            ("projectTask",json!(null)),("sessionId",json!("new")),("startedAt",json!(15)),
            ("exited",json!(0)),("operator",json!(true)),("needsInput",json!(true))]{
            let mut changed=t.clone();changed[key]=value;
            assert_ne!(capture(&changed,&bound).as_ref(),Some(&bound));
        }
    }
}

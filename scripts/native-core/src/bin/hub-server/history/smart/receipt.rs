use super::*;

// Only legacy delivery failures need a second look. The ordinary overview contains no receipts.
pub(super) fn source(saved:&V,t:&V)->Option<String>{
    if saved["enabled"]!=true||t["agent"]!="codex"||!t["sessionId"].is_string(){return None}
    let row=saved["recent"].as_array()?.iter().find(|r|r["requestId"]==saved["currentId"])?;
    if row["agent"]!="codex"||row["channel"]!="terminal"||row["status"]!="failed"||
        !row["reason"].is_null()&&row["reason"]!="delivery"||!row["history"].as_array()?.is_empty(){return None}
    Some(row["source"].as_str().filter(|s|!s.is_empty()&&s.len()<=256)?.into())
}

pub(super) async fn reconcile(h:&Hub,t:&V,key:&str,out:&mut V){
    let Some(current)=out["recent"].as_array().and_then(|r|r.iter().find(|r|r["requestId"]==out["currentId"]))else{return};
    if current["status"]!="failed"||current["reason"]=="cli"{return}
    let url=format!("http://127.0.0.1:{}/chat-input",h.host.port);
    let req=json!({"op":"probe","request":{"id":t["id"],"_queueId":key,
        "expectedStartedAt":t["startedAt"],"expectedSessionId":t["sessionId"]}});
    let Ok(res)=h.host.client.post(url).header("x-token",&h.auth.token).json(&req).send().await else{return};
    if !res.status().is_success(){return}
    if let Ok(ack)=res.json::<V>().await{apply(out,&ack)}
}
fn apply(out:&mut V,ack:&V){
    if ack["ok"]!=true||ack["queued"]==true{return}
    if ack["queueState"]=="skipped"{
        if let Some(previous)=out["recent"].as_array().into_iter().flatten().find(|r|
            r["agent"]=="codex"&&r["channel"]=="terminal"&&r["endedAt"].is_null()&&
            matches!(r["status"].as_str(),Some("running"|"waiting"|"approval"|"reconnecting"))&&
            (r["confirming"]==true||r["history"].as_array().is_some_and(|a|!a.is_empty()))){
            out["currentId"]=previous["requestId"].clone();return
        }
    }
    out["currentId"]=V::Null
}
#[cfg(test)]mod tests;

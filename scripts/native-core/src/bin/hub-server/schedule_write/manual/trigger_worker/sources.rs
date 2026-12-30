use super::*;
use std::collections::HashSet;
pub type Ids=HashSet<String>;
pub async fn read(h:&Hub,ids:&Ids)->Option<Vec<V>>{
    if ids.is_empty(){return None}
    let reply=h.host.client.post(format!("http://127.0.0.1:{}/schedule-sources",h.host.port))
        .header("x-token",&h.auth.token).json(&json!({"sessions":ids})).send().await.ok()?;
    // A surviving pre-upgrade PTY host does not yet support filtered reads.
    let info=if reply.status().as_u16()==404{h.host.info(&h.auth.token).await.ok()?}
        else{reply.error_for_status().ok()?.json::<V>().await.ok()?};
    if info["pid"]!=h.host.pid||info["runtime"]!="rust"{return None}
    let mut sources=Vec::new();
    for t in info["terms"].as_array()?{
        let m=&t["meta"];
        if !ids.contains(m["sessionId"].as_str().unwrap_or_default()){continue}
        let mut meta=json!({});
        for key in ["agent","sessionId","accountId","cwd","status","turnEndedAt","turnStoppedAt",
            "turnAborted","operator","needsInput","remoteRun","hibernation","startupBlock"]{
            meta[key]=m[key].clone();
        }
        meta["account"]=json!({"id":m["account"]["id"]});
        sources.push(json!({"id":t["id"],"pid":t["pid"],"startedAt":t["startedAt"],"exited":t["exited"],"meta":meta}));
    }
    sources.sort_by(|a,b|a["id"].as_str().cmp(&b["id"].as_str()));
    Some(sources)
}

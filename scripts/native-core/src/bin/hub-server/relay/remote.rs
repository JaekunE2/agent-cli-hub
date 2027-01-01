use super::{Config,Duration,Value,json};
use reqwest::{Client,Method};
pub(super) mod replies;
pub fn client()->Option<&'static Client>{
    static HTTP:std::sync::OnceLock<Client>=std::sync::OnceLock::new();
    if HTTP.get().is_none(){
        let client=Client::builder().redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(8)).build().ok()?;
        let _=HTTP.set(client);
    }
    HTTP.get()
}
pub fn device_id(id:&str)->bool{
    (1..=128).contains(&id.len())&&id.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_".contains(&b))
}
pub async fn fetch(c:&Config,method:Method,path:&str,body:Option<Value>)->Option<Value>{
    let mut req=client()?.request(method,format!("{}/api/relay/{path}",c.base))
        .header("X-Relay-Secret",&c.secret);
    if let Some(data)=body{req=req.json(&data)}
    let mut res=req.send().await.ok()?;
    if !res.status().is_success(){return None}
    let mut bytes=Vec::new();
    while let Some(chunk)=res.chunk().await.ok()?{
        if bytes.len()+chunk.len()>65536{return None}
        bytes.extend_from_slice(&chunk);
    }
    if bytes.is_empty(){return Some(json!({}))}
    let data:Value=serde_json::from_slice(&bytes).ok()?;
    (data.is_object()&&data["ok"]!=false).then_some(data)
}
pub fn summary(c:&Config)->Value{
    let fixed=if c.enabled{format!("{}/h/{}/",c.base,c.id)}else{String::new()};
    json!({"ok":true,"enabled":c.enabled,"fixedUrl":fixed})
}
pub async fn status(c:&Config,online:&std::sync::atomic::AtomicBool)->Value{
    let mut out=summary(c);
    let info=out.as_object_mut().unwrap();
    info.extend(json!({"canManage":true,"hubId":c.id,"relayUrl":c.base,"connected":false,
        "devices":[],"maxDevices":3,"pendingPair":null,"lastError":""}).as_object().unwrap().clone());
    if !c.enabled{return out}
    let d=super::timeout(Duration::from_secs(5),fetch(c,Method::GET,&format!("status/{}",c.id),None))
        .await.ok().flatten().unwrap_or_default();
    let rows=d["devices"].as_array();
    let devices:Vec<_>=rows.into_iter().flatten().filter(|v|v["id"].as_str().is_some_and(device_id))
        .map(|v|json!({"id":v["id"],"label":v["label"].as_str(),"role":v["role"].as_str(),
            "lastSeenAt":v["lastSeenAt"].as_u64(),"expiresAt":v["expiresAt"].as_u64()})).collect();
    out["remoteVerified"]=json!(d["online"].is_boolean());
    out["connected"]=json!(d["online"]==true&&online.load(super::Ordering::Acquire));
    out["devicesVerified"]=json!(rows.is_some_and(|v|v.len()==devices.len()));
    out["devices"]=Value::Array(devices);
    out["maxDevices"]=json!(d["maxDevices"].as_u64().filter(|n|*n>0).unwrap_or(3));
    out
}

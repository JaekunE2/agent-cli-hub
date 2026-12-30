use super::*;
#[cfg(test)]mod tests;
const MISSING_APP:Error=(Code::NOT_FOUND,"내 앱에서 AI Relay를 등록하세요.");
const DISCONNECTED:Error=(Code::BAD_GATEWAY,"AI Relay 앱이 응답하지 않습니다. 앱 포트와 실행 상태를 확인하세요.");
mod fetch;
mod diagnose;
pub(super) mod recovery;
pub(super) use diagnose::status as diagnose;
fn unified(a:&V)->bool{
    a["id"]=="ai-relay"||a["storeSource"]["manifestId"]=="ai-relay"&&a["type"]=="url"&&
        matches!(text(&a["entryUrl"]),"http://127.0.0.1:4792"|"http://127.0.0.1:4792/")
}
fn resolve(d:&V)->Result<(&V,u16)>{
    let a=rows(&d["apps"]);
    let app=a.iter().find(|v|v["id"]=="ai-relay").or_else(||a.iter().find(|v|unified(v)))
        .or_else(||a.iter().find(|v|v["id"]=="dots-relay")).ok_or(MISSING_APP)?;
    let key="DOTS_RELAY_PORT";
    let p=if !app["env"][key].is_null(){Some(&app["env"][key])}else{
        rows(&app["settings"]).iter().find(|s|s["key"]==key).map(|s|&s["default"])
    };
    let port=match p{
        None=>4789,Some(v)=>v.as_u64().and_then(|n|u16::try_from(n).ok()).or_else(||text(v).parse().ok()).ok_or(INVALID)?
    };
    if port<1024||matches!(port,7777|7792|7795|7796){return Err(INVALID)}
    Ok((app,port))
}
fn body(op:&str,b:&V)->Result<Option<V>>{
    if op=="status"{return Ok(None)}
    if op!="config"{
        let parts:Vec<_>=op.split('/').collect();
        let ["thread",id,"toggle"|"reset"]=parts.as_slice()else{return Err(INVALID)};
        if !id.starts_with('P')||!(2..=13).contains(&id.len())||!id[1..].bytes().all(|x|x.is_ascii_digit()){return Err(INVALID)}
    }
    let mut safe=json!({});
    if let Some(v)=b["paused"].as_bool(){safe["paused"]=v.into()}
    if op=="config"&&b["maxTurns"].is_u64(){safe["maxTurns"]=b["maxTurns"].clone()}
    Ok(Some(safe))
}
pub(super) fn proxy(op:&str,b:&V)->Result<V>{
    let safe=body(op,b)?;
    let d=file("apps.json")?.read()?.ok_or(MISSING_APP)?;
    let (_,port)=resolve(&d)?;
    tokio::runtime::Handle::current().block_on(fetch::proxy(port,op,safe))
}

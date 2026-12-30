use super::*;
mod stop;
pub(super) fn project<'a>(data:&'a V,b:&V)->Result<&'a V>{
    let p=rows(&data["projects"]).iter().find(|p|p["id"]==b["id"]).ok_or(UNKNOWN)?;
    if p["revision"]!=b["revision"]{return Err(STALE)}
    if p["archivedAt"].as_u64().unwrap_or(0)==0{return Err((StatusCode::CONFLICT,"프로젝트를 먼저 보관하세요."))}
    let link=&data["links"][text(&b["id"])];
    if rows(&p["tasks"]).iter().any(|t|t["nativeLaunch"].is_object()||cycle::uncertain(t,link)||
        t["lastRun"]["apiChatId"].is_string()&&t["lastRun"]["endedAt"].is_null()){return Err(FROZEN)}
    Ok(p)
}
pub(super) fn inspect(b:&V,terms:&[V])->Result<(Vec<V>,Vec<V>)>{
    let (_,data)=transaction::open()?;
    let p=project(&data,b)?;
    let mut stops=vec![];
    for u in terms.iter().filter(|u|u["projectTask"]["projectId"]==b["id"]&&u["exited"].is_null()){
        if b["stopRunning"]!=true{return Err(FROZEN)}
        stops.push(stop::permit(&data,p,u)?);
    }
    let mut ids=vec![];
    if b["deleteConversations"]==true{
        let link=&data["links"][text(&b["id"])];
        for t in rows(&p["tasks"]){
            let sid=&t["lastSessionId"];
            if !crate::schedule::input::uuid(text(sid))||!rows(&link["ids"]).contains(sid)||
                link["tasks"][text(sid)]!=t["id"]||!crate::schedule::input::uuid(text(&t["lastRun"]["runId"]))||
                data["links"].as_object().ok_or(IO)?.iter().any(|(k,v)|*k!=b["id"]&&rows(&v["ids"]).contains(sid))||
                rows(&data["hidden"]).contains(sid){continue}
            ids.push(sid.clone());
        }
    }
    Ok((stops,ids))
}

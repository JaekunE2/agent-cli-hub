use super::*;
use crate::{workspace::folder,schedule::storage::digest};
const CHANGED:Fail=(Code::CONFLICT,"현재 실행 중인 일반 작업 세션을 선택하세요.");
fn identity(cwd:&V)->Result<String>{
    let dir=folder::inspect(text(cwd)).ok_or(CHANGED)?;
    Ok(digest(json!([dir["identity"],dir["key"]]).to_string().as_bytes()))
}
pub fn proof(t:&V)->Result<V>{
    let agent=text(&t["agent"]);
    if !matches!(agent,"claude"|"codex"|"agy"|"cursor")||!t["exited"].is_null()||
        !t["pid"].as_u64().is_some_and(|n|n>0)||!t["startedAt"].is_u64()||
        !t["projectTask"].is_null()||!t["appId"].is_null()||
        ["operator","research","projectMerge","remoteRun","hibernation","restoring","appSession"]
            .iter().any(|k|t[*k]==true){return Err(CHANGED)}
    let tag=digest(json!([t["id"],t["startedAt"],t["pid"],agent,t["account"]["id"],identity(&t["cwd"])?])
        .to_string().as_bytes());
    Ok(json!({"tag":tag,"sid":t["sessionId"]}))
}
pub fn find<'a>(terms:&'a[V],id:&V)->Result<&'a V>{
    let key=text(id);
    if key.is_empty()||key.len()>16||!key.bytes().all(|b|b.is_ascii_digit()){return Err(INVALID)}
    terms.iter().find(|t|t["id"]==key).ok_or(CHANGED)
}
pub fn check<'a>(terms:&'a[V],id:&V,saved:&V)->Result<&'a V>{
    let t=find(terms,id)?;
    if saved["tag"]!=proof(t)?["tag"]||!saved["sid"].is_null()&&saved["sid"]!=t["sessionId"]{
        return Err(CHANGED)
    }
    if let Some(sid)=t["sessionId"].as_str(){
        if policy::read().ok_or(IO)?.hidden.contains(sid)||terms.iter().any(|p|p["id"]!=*id&&
            p["sessionId"]==sid&&p["exited"].is_null()){return Err(CHANGED)}
    }
    Ok(t)
}
pub fn destination(r:&V)->Result<String>{
    let agent=text(&r["targetAgent"]);
    if !matches!(agent,"claude"|"codex"|"agy"){return Err(INVALID)}
    identity(&r["targetCwd"])
}

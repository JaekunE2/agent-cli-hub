use super::*;
use crate::Hub;
use axum::extract::{State,Path as Id};
mod open;
pub(crate) use open::resolve;
#[cfg(windows)]pub(crate) use open::extend_shell_path;
mod send;
pub use open::open;
pub use send::send;
pub(super) use send::deliver;
fn changed()->Fail{fail(Code::CONFLICT,"연결할 세션이 바뀌었거나 사용 중입니다. 앱의 연결 상태를 확인하세요.")}
fn offline()->Fail{fail(Code::BAD_GATEWAY,"터미널 연결 상태를 확인할 수 없습니다.")}
fn same(a:&str,b:&str)->bool{
    if a.is_empty()||b.is_empty(){return false}
    #[cfg(windows)]
    {Path::new(&a.to_lowercase())==Path::new(&b.to_lowercase())}
    #[cfg(not(windows))]
    {Path::new(a)==Path::new(b)}
}
pub(super) async fn find(h:&Hub,app:&V)->Result<Option<V>,Fail>{
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|offline())?;
    let sid=text(&app["session"]["pinnedSessionId"]);
    let own=|t:&V|t["appId"]==app["id"];
    let mut candidates=terms.into_iter().filter(|t|{
        if !t["exited"].is_null(){return false}
        if !sid.is_empty(){return t["sessionId"]==sid}
        own(t)||t["appId"].is_null()&&t["operator"]!=true&&app["session"]["autoMatchCwd"]==true&&
            matches!(text(&t["agent"]),"codex"|"claude"|"agy")&&same(text(&app["cwd"]),text(&t["cwd"]))
    }).collect::<Vec<_>>();
    if candidates.iter().any(own){candidates.retain(own)}
    if candidates.len()>1{return Err(changed())}
    let Some(t)=candidates.pop()else{return Ok(None)};
    if t["operator"]==true||t["hibernation"]==true||!t["appId"].is_null()&&!own(&t){return Err(changed())}
    Ok(Some(t))
}
pub(super) async fn ready(h:&Hub,app:&V)->Result<V,Fail>{
    find(h,app).await?.filter(|t|t["appReady"]==true).ok_or_else(changed)
}
pub(super) async fn summary(h:&Hub,app:&V)->V{
    match find(h,app).await{
        Ok(Some(t))=>json!({"term":t,"actionTermId":if t["appReady"]==true{&t["id"]}else{&V::Null},
            "sessionId":t["sessionId"],"status":t["status"]}),
        Ok(None)=>json!({"sessionId":app["session"]["pinnedSessionId"],"status":"offline"}),
        Err(_)=>json!({"status":"unavailable"})
    }
}

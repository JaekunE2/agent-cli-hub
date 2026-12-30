use super::*;
use edit::run::approved;
use tokio::task::spawn_blocking;
pub(super) mod atomic;
mod request;
mod model;
mod decision;
mod assign;
mod review;
mod basis;
mod config;
pub(in crate::projects) mod display;
static ACTIVE:std::sync::LazyLock<Mutex<HashMap<String,String>>>=std::sync::LazyLock::new(Default::default);
struct Active(String);
impl Drop for Active{
    fn drop(&mut self){if let Ok(mut map)=ACTIVE.lock(){map.remove(&self.0);}}
}
pub(crate) async fn handle(State(h):State<Hub>,headers:HeaderMap,method:axum::http::Method,Query(q):Query<Params>,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return deny()}
    if method==axum::http::Method::PUT{return submit(h,b,true,false).await}
    requests::post(h,"/api/projects/leader",q,b,None).await
}
pub(crate) async fn relay(h:Hub,mut b:V)->Reply{
    let auth=h.auth.clone();
    if ["settings","account","agent","model","env","execution","serverId","cwd","path","apiExecution"].iter()
        .any(|k|b.get(*k).is_some())||crate::library::remote::redact(&mut b,&auth.token){return deny()}
    let (code,Json(mut out))=submit(h,b,false,true).await;
    crate::library::remote::redact(&mut out,&auth.token);
    (code,Json(out))
}
pub(super) async fn submit(h:Hub,b:V,put:bool,relay:bool)->Reply{
    let pid=text(&b["projectId"]);
    let id=text(&b["id"]);
    if pid.is_empty()||pid.len()>80||!put&&(id.len()!=32||!id.bytes().all(|c|c.is_ascii_digit()||matches!(c,b'a'..=b'f'))){return bad()}
    let Some(work_guard)=crate::activity::begin(&h,"리더 설계")else{return stale()};
    let lease={
        let Ok(mut map)=ACTIVE.lock()else{return stale()};
        if map.contains_key(pid){return fail(StatusCode::CONFLICT,"진행 중인 요청 결과를 기다려 주세요.")}
        map.insert(pid.to_owned(),id.to_owned());
        Active(pid.to_owned())
    };
    let result=tokio::spawn(async move{
        let _lease=work_guard;
        let _hold=lease;
        let hub=h.clone();
        let action=spawn_blocking(move||request::open(&hub,b,put,relay)).await.map_err(|_|bad())??;
        match action{
            request::Action::Return(v)=>Ok(v),
            request::Action::Generate(v)=>model::run(h,v).await
        }
    }).await.unwrap_or_else(|_|Err(stale()));
    result.map(ok).unwrap_or_else(|e|e)
}

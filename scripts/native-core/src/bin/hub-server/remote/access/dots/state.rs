use super::*;
use pickle::share::{label,live};
use tokio::runtime::Handle;
mod query;
mod external;
pub(super) use external::{mode,external};
mod artifact;
#[cfg(test)]mod tests;
#[cfg(test)]pub(super) use tests::verify;
mod control;
mod decide;
mod execute;
mod jobs;
pub(in crate::remote::access) use jobs::job_summary;
mod delivery;
pub(super) use delivery::send;
const STORE:&str="dots-sessions.json";
const DENIED:Error=(Code::FORBIDDEN,"Dot에 공유된 세션이 아닙니다. 공유 상태와 요청 권한을 확인하세요.");
const MISSING_TERM:Error=(Code::NOT_FOUND,"대상 세션을 찾지 못해 새 터미널을 열지 않았습니다.");
fn iso()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}
fn id(t:&V)->String{label(t).trim_start_matches("t:").into()}
fn binding(t:&V)->V{json!({"term":label(t),"termId":id(t),"startedAt":t["startedAt"],"sessionId":t["sessionId"],"agent":t["agent"],"pid":t["pid"]})}
fn matches(t:&V,g:&V)->bool{
    t["operator"]!=true&&t["exited"].is_null()&&t["startedAt"].is_u64()&&t["pid"].is_u64()&&
    (g["term"]==label(t)||g["termId"]==id(t))&&g["startedAt"]==t["startedAt"]&&g["pid"]==t["pid"]&&
    (!g["agent"].is_string()||t["agent"]==g["agent"])&&(text(&g["sessionId"]).is_empty()||g["sessionId"]==t["sessionId"])
}
fn permitted(d:&V,t:&V)->bool{
    d["mode"]=="on"||rows(&d["grants"]).iter().any(|g|matches(t,g))
}
fn transaction(f:impl FnOnce(&mut V)->Result<V>)->Result<V>{
    let _g=WRITE.lock().map_err(|_|IO)?;
    let file=file(STORE)?;
    let mut state=control::load(&file)?;
    let out=f(&mut state)?;
    file.save(&state)?;
    Ok(out)
}
fn db()->Result<V>{control::load(&file(STORE)?)}
pub(super) fn route(h:&Hub,op:&str,b:&V)->Result<V>{
    match op{
        "sessions"|"sessions/mode"|"sessions/share"=>control::admin(h,op,b),
        "sessions/decide"=>decide::answer(h,b),
        "open-hub-session"|"dispatch"=>decide::start(h,b),
        "jobs"=>jobs::all(h,b),
        "artifact"=>artifact::run(h,b),
        "read-session"=>query::read(h,b),
        _=>Err(INVALID)
    }
}

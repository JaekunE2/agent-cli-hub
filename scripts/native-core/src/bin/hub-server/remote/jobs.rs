use super::*;
mod action;
pub(super) mod transfer;
mod execute;
mod capacity;
mod devices;
mod parse;
mod request;
mod schedule;
mod reap;
mod run;
mod observe;
pub(crate) use observe::observe;
#[cfg(test)]mod tests;
const INVALID:Error=(Code::BAD_REQUEST,"GPU 장치, 메모리 또는 예상 시간을 확인하세요.");
const STALE:Error=(Code::CONFLICT,"GPU 작업 상태가 변경되었습니다.");
const UNKNOWN:Error=(Code::NOT_FOUND,"GPU 예약을 찾을 수 없습니다.");
const READ_ONLY:Error=(Code::SERVICE_UNAVAILABLE,"이 허브는 조회 전용입니다. 기본 허브에서 GPU 대기열을 변경하세요.");
static STORE:std::sync::OnceLock<String>=std::sync::OnceLock::new();
fn num(v:&V)->u64{v.as_u64().unwrap_or(0)}
fn opt(v:&V,key:&str,n:u64)->u64{v[key].as_u64().unwrap_or(n)}
fn now()->u64{crate::usage::millis() as u64}
fn load(file:&File)->Result<V>{
    let state=file.read()?.unwrap_or_else(||json!({"seq":0,"tickets":[]}));
    if !state["tickets"].is_array()||rows(&state["tickets"]).iter().any(|t|!t["id"].is_string()||!t["status"].is_string())||
        !state["seq"].is_null()&&!state["seq"].is_u64(){return Err(IO)}
    Ok(state)
}
pub(super) async fn query(State(h):State<Hub>,headers:HeaderMap,OriginalUri(u):OriginalUri,
    Query(q):Query<HashMap<String,String>>)->Reply{
    if !sessions::local(&headers){return error(NO)}
    serve(h,u.path(),json!(q),false).await
}
pub(super) async fn update(State(h):State<Hub>,headers:HeaderMap,OriginalUri(u):OriginalUri,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return error(NO)}
    serve(h,u.path(),b,true).await
}
async fn serve(h:Hub,path:&str,b:V,write:bool)->Reply{
    if write&&!crate::instance::enabled(h.port,"CCD_GPU_GRANT"){return error(READ_ONLY)}
    if !b.is_object()||b.to_string().len()>65536{return error(INVALID)}
    let op=path.rsplit('/').next().unwrap_or("").to_owned();
    let _guard=HOSTS.read().await;
    let r=tokio::task::spawn_blocking(move||run::handle(h.port,&op,b)).await.unwrap_or(Err(IO));
    match r{Ok(v)=>(Code::OK,Json(v)),Err(e)=>error(e)}
}

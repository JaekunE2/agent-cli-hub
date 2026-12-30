use super::*;
use transfer::rpc;
mod start;
mod follow;
mod retry;
const DENIED:Error=(Code::FORBIDDEN,"이 작업을 시작한 로컬 CLI에서만 접근할 수 있습니다.");
const UNCLEAR:Error=(Code::CONFLICT,"시작 여부를 확인하지 못했습니다. 예약 내역을 확인하세요.");
pub(super) fn dispatch(op:&str,b:&V,state:&V)->Result<V>{
    let id=text(&b["id"]);
    if !transfer::valid_id(id){return Err(INVALID)}
    let t=rows(&state["tickets"]).iter().find(|v|v["id"]==id).ok_or(UNKNOWN)?;
    if op!="fetch"&&(t["nativeGrant"].is_null()||t["nativeGrant"]!=proof(b)?){return Err(DENIED)}
    let server=target(t)?;
    match op{
        "execute"=>start::run(id,t,&server,b),
        "follow"=>follow::poll(t,&server,num(&b["offset"])),
        "fetch"=>retry::request(t,&server),
        _=>Err(INVALID)
    }
}
fn target(t:&V)->Result<V>{
    let (id,index)=text(&t["gpu"]).split_once(':').ok_or(STALE)?;
    if !registry::id(id)||index.parse::<u64>().ok()!=t["gpuIndex"].as_u64(){return Err(STALE)}
    let s=servers::find(id)?;
    registry::validate::server(&s)?;
    if let Some(plan)=t.get("transfer"){
        let endpoint=format!("{}:{}",text(&s["ssh"]),opt(&s,"port",22));
        if plan["server"]!=endpoint{return Err(CHANGED)}
    }
    Ok(s)
}
pub(super) fn proof(v:&V)->Result<String>{
    let key=text(&v["grantKey"]);
    if key.len()!=32||!key.bytes().all(|c|c.is_ascii_hexdigit()){return Err(DENIED)}
    Ok(crate::schedule::storage::digest(key.as_bytes()))
}
fn update(id:&str,change:impl FnOnce(&mut V)->Result<()>)->Result<V>{
    let _lock=UPDATE.lock().map_err(|_|IO)?;
    let f=File::open(STORE.get().ok_or(IO)?.as_str())?;
    let mut state=load(&f)?;
    let t=state["tickets"].as_array_mut().ok_or(IO)?.iter_mut().find(|v|v["id"]==id).ok_or(UNKNOWN)?;
    change(t)?;
    let out=t.clone();
    f.save(&state)?;
    Ok(out)
}
pub(super) fn resume(s:&V){follow::recover(s)}

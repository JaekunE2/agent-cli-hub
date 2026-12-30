use super::*;
use std::sync::{LazyLock,Mutex};
static PENDING:LazyLock<Mutex<HashMap<String,V>>>=LazyLock::new(Default::default);
pub(super) fn matches(p:&V,item:&V)->bool{
    item["digest"]==crate::schedule::storage::digest(p.to_string().as_bytes())
}
pub(in crate::projects) fn save(p:&V,t:&V,v:&V,action:&str,extra:V)->Output{
    let digest=crate::schedule::storage::digest(p.to_string().as_bytes());
    let mut jobs=PENDING.lock().map_err(|_|deny(IO))?;
    jobs.retain(|_,k|k["until"].as_u64().unwrap_or(0)>=now());
    if jobs.len()>=128{return Err(conflict("검토 중인 병합 요청이 많습니다. 잠시 후 다시 시도하세요."))}
    let id=crate::schedule_write::new_uuid().map_err(|_|deny(IO))?;
    jobs.insert(id.clone(),json!({"until":now()+120000,"projectId":p["id"],"taskId":t["id"],
        "cwd":p["cwd"],"digest":digest,"preview":v,"action":action,"extra":extra}));
    Ok(json!(id))
}
pub(in crate::projects) fn consume(p:&V,t:&V,b:&V,action:&str)->Output{
    let item=PENDING.lock().map_err(|_|deny(IO))?.remove(text(&b[action])).ok_or_else(changed)?;
    if item["projectId"]!=p["id"]||item["taskId"]!=t["id"]||item["cwd"]!=p["cwd"]||
        item["action"]!=action||item["until"].as_u64().unwrap_or(0)<now()||!matches(p,&item){return Err(changed())}
    Ok(item)
}

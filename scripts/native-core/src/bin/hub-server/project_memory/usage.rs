use super::*;

// Explicitly opening a memory counts as use. Searching never changes confidence.
const NAME:&str=".memory-uses.json";
pub(super) fn load(dir:&Path)->V{
    files::read(&dir.join(NAME),65536).ok().flatten()
        .and_then(|b|serde_json::from_slice::<V>(&b).ok()).filter(V::is_object).unwrap_or_else(||json!({}))
}
pub(super) fn record(dir:&Path,id:&str){
    if !notes::ID.is_match(id){return}
    let Ok(_guard)=GATE.try_lock()else{return};
    let mut uses=load(dir);
    let key=hash(id);
    let count=uses[&key]["n"].as_u64().unwrap_or(0).min(999);
    uses[&key]=json!({"n":count+1,"at":crate::usage::millis()});
    if let Some(map)=uses.as_object_mut(){
        while map.len()>256{
            let Some(k)=map.iter().min_by_key(|(_,v)|v["at"].as_i64()).map(|(k,_)|k.clone())else{break};
            map.remove(&k);
        }
    }
    let _=files::atomic(&dir.join(NAME),uses.to_string().as_bytes());
}
pub(super) fn at(id:&str)->i64{
    let Some(date)=id.get(..24)else{return 0};
    let Some(time)=date.get(11..)else{return 0};
    chrono::DateTime::parse_from_rfc3339(&format!("{}{}", &date[..11],time.replace('-',":")))
        .map_or(0,|v|v.timestamp_millis())
}
pub(super) fn weight(uses:&V,id:&str,kind:&str)->i32{
    let age=crate::usage::millis().saturating_sub(at(id))/86_400_000;
    let frequency=uses[hash(id)]["n"].as_u64().unwrap_or_default().min(2) as i32;
    let fresh=match age{0..=7=>2,8..=30=>1,_=>0};
    fresh+frequency+if decisions::state(kind){3}else{0}
}

use super::*;
fn save(ids:V,bus:events::Bus)->Option<bool>{
    let mut guard=STORE.lock().ok()?;
    let store=guard.get_or_insert_with(Inbox::default);
    let file=Path::new(FILE);
    checked(file)?;
    let Some(fresh)=reads(store)?.mark(Some(file),&ids).ok()? else{return Some(false)};
    if !fresh.is_empty(){events::publish(&bus,"attention-seen",&json!({"ids":fresh}))}
    Some(true)
}
pub async fn mark(State(h):State<Hub>,Json(mut b):Json<V>)->(StatusCode,Json<V>){
    let result=tokio::task::spawn_blocking(move||save(b.get_mut("ids").map(V::take).unwrap_or_default(),h.bus)).await;
    let status=match result{
        Ok(Some(true))=>StatusCode::OK,
        Ok(Some(false))=>StatusCode::BAD_REQUEST,
        _=>StatusCode::SERVICE_UNAVAILABLE
    };
    (status,Json(json!({"ok":status==StatusCode::OK})))
}

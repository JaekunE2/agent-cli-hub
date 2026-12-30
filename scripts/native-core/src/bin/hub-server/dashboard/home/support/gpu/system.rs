use super::*;
pub(super) fn servers(state:&V,cfg:&V,relay:bool)->Result<Vec<V>>{
    crate::remote::servers::snapshot(state,cfg,relay).map_err(|e|e.0)
}
pub(super) fn ram(active:&[V],margin:u64)->V{
    let reserved=active.iter().filter(|t|text(&t["gpu"]).starts_with("local:"))
        .fold(0u64,|n,t|n.saturating_add(t["ramMB"].as_u64().unwrap_or(0)));
    let Some((total,used))=sessions::metrics::memory() else{return V::Null};
    json!({"totalMB":total>>20,"freeMB":total.saturating_sub(used)>>20,"reservedMB":reserved,"marginMB":margin})
}

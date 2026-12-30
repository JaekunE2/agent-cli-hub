use super::*;

// A process check also fingerprints the executable and script, not just the
// saved command. Never invoke a process or contact the server during sync.
pub fn recent(root:&Path,name:&str,cfg:&V)->bool{
    if cfg["managed"]!=true||cfg["enabled"]==false{return false}
    let cached=CHECKS.lock().ok().and_then(|c|c.get(&(root.to_owned(),name.to_owned())).cloned());
    let Some((hash,check,identity,true))=cached else{return false};
    let age=(crate::usage::millis() as i128)-i128::from(check["at"].as_u64().unwrap_or_default());
    if hash!=stamp(cfg)||check["ok"]!=true||!(0..=600_000).contains(&age){return false}
    match identity{
        None=>!s(cfg,"url").is_empty(),
        Some(before)=>stdio::Plan::checked(cfg).is_ok_and(|p|p.identity==before),
    }
}

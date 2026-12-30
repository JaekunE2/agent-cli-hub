use super::*;
use std::collections::HashSet;
#[allow(dead_code)]
#[path="../../../../scheduler/retention.rs"] mod retention;
pub fn trim(data:&mut V,at:i64)->Result<()>{
    let expired=retention::prune_at(data,at).map_err(|_|BUSY)?;
    let keys=data["manualRequests"].as_object_mut().ok_or(BUSY)?;
    for k in expired[0].as_array().ok_or(BUSY)?{keys.remove(k.as_str().ok_or(BUSY)?);}
    for (i,key) in [(1,"runs"),(2,"schedules")]{
        let drop:HashSet<_>=expired[i].as_array().ok_or(BUSY)?.iter().filter_map(V::as_u64).collect();
        if drop.is_empty(){continue}
        let mut n=0;
        data[key].as_array_mut().ok_or(BUSY)?.retain(|_|{
            n+=1;
            !drop.contains(&(n-1))
        });
    }
    Ok(())
}

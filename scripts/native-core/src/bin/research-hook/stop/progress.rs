use super::*;
use sha1::{Digest,Sha1};

pub fn update(r:&Path,s:&mut V,input:&V,now:i64)->(u64,u64){
    let mut ap=s.as_object_mut().unwrap().shift_remove("autopilot").filter(V::is_object).unwrap_or(json!({}));
    let size=r.join("JOURNAL.md").metadata().map_or(0,|m|m.len());
    let fp=format!("{:x}",Sha1::digest(format!("{s}:{size}")))[..16].to_string();
    let idle=if input["stop_hook_active"]==true&&ap["lastFp"]==fp{
        ap["noProgress"].as_u64().unwrap_or(0).saturating_add(1)
    }else{0};
    ap["noProgress"]=json!(idle);
    ap["lastFp"]=json!(fp);
    let mut turns=ap["turns"].take().as_array().cloned().unwrap_or_default();
    turns.retain(|v|v.as_i64().is_some_and(|t|t>now-3600000));
    let count=turns.len() as u64;
    ap["turns"]=V::Array(turns);
    s["autopilot"]=ap;
    (idle,count)
}

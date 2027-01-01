use super::*;
use crate::Hub;

// A relay envelope alone cannot grant or exercise a mobile reply permission.
fn authorized(status:&Value,id:&str,now:u64)->Option<u64>{
    if !device_id(id)||status["online"]!=true{return None}
    let mut matches=status["devices"].as_array()?.iter().filter(|d|d["id"]==id);
    let d=matches.next()?;
    if matches.next().is_some()||d["role"]!="full"||d["revoked"]==true||!d["revokedAt"].is_null(){return None}
    let until=if d["expiresAt"].is_null(){u64::MAX}else{d["expiresAt"].as_u64()?};
    (until>now).then_some(until)
}
pub(crate) async fn reply_access(h:&Hub,id:&str)->Option<u64>{
    let (cfg,online)=h.relay.snapshot()?;
    if !cfg.enabled||!device_id(id)||!online.load(super::super::Ordering::Acquire){return None}
    let status=super::super::timeout(Duration::from_secs(5),
        fetch(&cfg,Method::GET,&format!("status/{}",cfg.id),None)).await.ok()??;
    let (current,live)=h.relay.snapshot()?;
    if !std::sync::Arc::ptr_eq(&current,&cfg)||!live.load(super::super::Ordering::Acquire){return None}
    authorized(&status,id,crate::usage::millis() as u64)
}

#[cfg(test)]
#[test]
fn only_current_paired_controllers_may_reply(){
    let mut status=json!({"online":true,"devices":[{"id":"phone","role":"readonly","expiresAt":100}]});
    assert!(authorized(&status,"phone",1).is_none());
    status["devices"][0]["role"]="full".into();
    assert_eq!(authorized(&status,"phone",1),Some(100));
    assert!(authorized(&status,"other",1).is_none());
    assert!(authorized(&status,"phone",100).is_none());
    status["devices"][0]["revoked"]=true.into();
    assert!(authorized(&status,"phone",1).is_none());
    status["devices"]=json!([]);
    assert!(authorized(&status,"phone",1).is_none());
}

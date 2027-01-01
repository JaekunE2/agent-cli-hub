use super::*;

// A timer owns its displayed second and any manual request in flight during its dispatch.
pub(super) fn timer(item:&V,runs:&[V],requested:i64,at:i64)->bool{
    if item["state"]!="active"||item["nativeTimer"]!=true||item["trigger"]["kind"]=="event"{return false}
    let first=requested.div_euclid(1000)*1000;
    ms(&item["nextRunAt"]).is_some_and(|next|next.div_euclid(1000)<=at.div_euclid(1000))||
        runs.iter().any(|r|r["scheduleId"]==item["id"]&&r["trigger"]=="timer"&&
            r["scheduleRevision"]==item["revision"]&&r["startedAt"].is_string()&&
            ms(&r["finishedAt"]).is_some_and(|end|end>=first))
}

#[cfg(test)]
#[test]
fn timer_owns_the_due_second_and_any_overlapping_request(){
    let mut item=json!({"state":"active","nativeTimer":true,"revision":1,"id":"s",
        "trigger":{"kind":"interval"},"nextRunAt":iso(10300).unwrap()});
    assert!(!timer(&item,&[],9900,9900));
    assert!(timer(&item,&[],10050,10060));
    assert!(timer(&item,&[],9800,10350));
    item["nextRunAt"]=iso(70300).unwrap().into();
    let mut r=json!({"scheduleId":"s","trigger":"timer","scheduleRevision":1,
        "startedAt":iso(10300).unwrap(),"finishedAt":iso(10450).unwrap()});
    assert!(timer(&item,&[r.clone()],10100,11400));
    assert!(timer(&item,&[r.clone()],10600,10630));
    assert!(!timer(&item,&[r.clone()],11100,11101));
    r["scheduleId"]="another".into();
    assert!(!timer(&item,&[r],10100,10410));
}

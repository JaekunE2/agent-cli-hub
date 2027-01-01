use super::*;
use crate::store::runs::scheduled_failure;

// Older journals identify the app by its map key. Never infer a missing
// action, accept a conflicting owner, or use an ambiguous run ID.
fn prior<'a>(r:&V,db:&'a V)->Option<&'a V>{
    let target=&r["targetSnapshot"];
    let app=target["appId"].as_str()?;
    let action=target["actionId"].as_str()?;
    let id=r["id"].as_str()?;
    if app.trim().is_empty()||action.trim().is_empty()||id.trim().is_empty(){return None}
    let mut entries=db.get(app)?.as_array()?.iter().filter(|v|v["runId"]==id);
    let v=entries.next()?;
    if entries.next().is_some()||v["status"]!="error"||v["actionId"]!=action{return None}
    if v.get("appId").is_some_and(|x|x!=app)||v.get("scheduled").is_some_and(|x|x.as_bool()!=Some(true)){return None}
    if r["nativeApp"]==true&&(v["appId"]!=app||v["scheduled"]!=true){return None}
    Some(v)
}

pub(super) fn attach(row:&mut V,r:&V,cache:&mut Option<V>){
    if let Some(obj)=row.as_object_mut(){obj.remove("errorSummary");}
    if r["status"]!="failed"||r["reason"]!="APP_FAILED"{return}
    // Translate only classifier-owned labels, never app logs, user text or stored data.
    let summary=if view::hint::public(r).is_some()||r["errorSummary"]==scheduled_failure(&V::Null){
        r["errorSummary"].clone()
    }else if let Some(v)=prior(r,history(r,cache)){scheduled_failure(v)}else{return};
    row["errorSummary"]=summary.as_str().and_then(crate::web::locale::fixed_label)
        .map(V::String).unwrap_or(summary);
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn scheduled_error_requires_one_matching_receipt(){
        let mut r=json!({"id":"r","targetSnapshot":{"appId":"a","actionId":"x"}});
        let v=json!({"status":"error","actionId":"x","runId":"r"});
        assert!(prior(&r,&json!({"a":[v]})).is_some());
        assert!(prior(&r,&json!({"a":[v,v]})).is_none());
        assert!(prior(&r,&json!({"b":[v]})).is_none());
        for (k,x) in [("status",json!("ok")),("appId",json!("b")),("scheduled",json!(false)),
            ("actionId",json!("y")),("runId",json!("s"))]{
            let mut other=v.clone();
            other[k]=x;
            assert!(prior(&r,&json!({"a":[other]})).is_none());
        }
        r["nativeApp"]=true.into();
        assert!(prior(&r,&json!({"a":[v]})).is_none());
    }
}

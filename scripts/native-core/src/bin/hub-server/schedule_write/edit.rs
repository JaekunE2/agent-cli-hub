use super::*;
pub fn apply(data:&mut V,id:Option<&str>,op:&str,b:&V,now:i64,terms:&[V])->Result<(V,bool)>{
    let items=data["schedules"].as_array_mut().ok_or(BUSY)?;
    let stamp=iso(now).map_err(|_|BUSY)?;
    let Some(id)=id else{
        if items.iter().filter(|x|x["state"]!="archived").count()>=200{
            return Err(("SCHEDULE_LIMIT","Schedule limit reached"))
        }
        let mut v=fields::parse(b,&V::Null,now)?;
        target::check(&mut v,terms,&V::Null)?;

        v["id"]=json!(target::uuid()?);
        v["state"]=json!("paused");
        v["revision"]=json!(1);
        v["createdAt"]=json!(stamp);
        v["updatedAt"]=json!(stamp);
        v["nextRunAt"]=V::Null;
        v["lastConsumedAt"]=V::Null;
        if b["activate"]==true{activate(&mut v,now)?}
        items.push(v.clone());
        return Ok((v,true))
    };
    let item=items.iter_mut().find(|x|x["id"]==id).ok_or(("SCHEDULE_MISSING","Schedule not found"))?;
    if item["state"]=="archived"||item["revision"]!=b["revision"]{return Err(CONFLICT)}
    if op=="update"{
        if item["state"]!="paused"{return Err(("SCHEDULE_CONFLICT","Pause before editing"))}
        let mut value=fields::parse(b,item,now)?;
        target::check(&mut value,terms,item)?;
        let fields=item.as_object_mut().ok_or(BUSY)?;
        for k in ["nativeTimer","nativeFolder","nativeAppKey","verification","verificationRoot","eventSeen","eventPending","eventError"]{fields.remove(k);}
        fields.extend(value.as_object().ok_or(BUSY)?.clone());
    }else if op=="resume"{
        if item["state"]=="active"{return Ok((item.clone(),false))}
        if bound::live(&item["target"]){bound::find(terms,&item["target"])?;}
        else{target::check(item,terms,&V::Null)?;}
        activate(item,now)?;
    }else{
        let state=if op=="pause"{"paused"}else{"archived"};
        if item["state"]==state{return Ok((item.clone(),false))}
        item["state"]=json!(state);
        item["nextRunAt"]=V::Null;
    }
    item["updatedAt"]=json!(stamp);
    item["revision"]=json!(item["revision"].as_u64().ok_or(BUSY)?+1);
    Ok((item.clone(),true))
}
fn activate(item:&mut V,now:i64)->Result<()>{
    let folder=!bound::live(&item["target"])&&item["nativeAppKey"].is_null();
    if folder{target::standalone(item)?;}
    item["nativeFolder"]=json!(folder);
    if item["overlap"]!="skip"{return Err(("CAPABILITY_UNSUPPORTED","Only skip overlap is available"))}
    let t=crate::schedule::preview::normalize(&item["trigger"],now).map_err(|_|CONFLICT)?;
    if t["kind"]=="event"{
        item["state"]=json!("active");
        item["nextRunAt"]=V::Null;
        return Ok(())
    }
    let next=crate::schedule::slot(&t,now,None,false).map_err(|_|CONFLICT)?.ok_or(CONFLICT)?;
    item["trigger"]=t;
    item["state"]=json!("active");
    item["nativeTimer"]=json!(true);
    item["nextRunAt"]=json!(iso(next).map_err(|_|BUSY)?);
    Ok(())
}
mod save;
pub use save::{save,persist};

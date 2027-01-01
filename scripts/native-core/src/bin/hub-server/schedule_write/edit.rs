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
        if view::needs_review(item)&&b["replaceUnsupported"]!=true&&(
            (!item["verification"].is_null()&&value["verification"]!=item["verification"])||
            (!item["target"]["fallbackAccountId"].is_null()&&value["target"]["fallbackAccountId"]!=item["target"]["fallbackAccountId"])||
            (matches!(item["overlap"].as_str(),Some("queue"|"replace"))&&value["overlap"]=="skip")||
            (item["trigger"]["event"]=="error"&&value["trigger"]!=item["trigger"])
        ){
            return Err(("SCHEDULE_CONFLICT","이전 예약 설정을 바꾸려면 변경 내용을 먼저 확인하세요."))
        }
        target::check(&mut value,terms,item)?;
        let fields=item.as_object_mut().ok_or(BUSY)?;
        for k in ["nativeTimer","nativeFolder","nativeAppKey","verification","verificationRoot","eventSeen","eventPending","eventError","eventBaselineRequired"]{fields.remove(k);}
        fields.extend(value.as_object().ok_or(BUSY)?.clone());
    }else if op=="resume"{
        if item["state"]=="active"{
            if item["nativeTimer"]!=true{return Err(("SCHEDULE_CONFLICT","이전 예약을 일시정지한 뒤 실행 대상을 확인하고 다시 시작하세요."))}
            return Ok((item.clone(),false))
        }
        if view::needs_review(item){return Err(("CAPABILITY_UNSUPPORTED","이전 예약의 지원되지 않는 설정을 먼저 확인하세요."))}
        if bound::live(&item["target"]){bound::find(terms,&item["target"])?;}
        else{target::check(item,terms,&V::Null)?;}
        activate(item,now)?;
    }else if op=="hold"{
        let held=b["held"].as_bool().ok_or(("INVALID_INPUT","held must be true or false"))?;
        let until=if held{
            match b.get("holdUntil"){
                None|Some(V::Null)=>None,
                Some(value) if manual::ms(value).is_some_and(|end|end>now)=>value.as_str().map(str::to_owned),
                _=>return Err(("INVALID_INPUT","holdUntil must be an RFC3339 timestamp")),
            }
        }else{None};
        let cur_held=item["held"]==true;
        let cur_until=item.get("holdUntil").and_then(V::as_str);
        if cur_held==held&&cur_until==until.as_deref(){return Ok((item.clone(),false))}
        item["held"]=json!(held);
        if let Some(u)=until{
            item["holdUntil"]=json!(u);
        }else if let Some(obj)=item.as_object_mut(){
            obj.remove("holdUntil");
        }
    }else{
        let state=if op=="pause"{"paused"}else{"archived"};
        if item["state"]==state{return Ok((item.clone(),false))}
        item["state"]=json!(state);
        item["nextRunAt"]=V::Null;
    }
    if matches!(op,"hold"|"resume"|"pause"){
        let action=if op=="hold"&&item["held"]==false{"release"}else{op};
        let entries=item.as_object_mut().ok_or(BUSY)?.entry("stateHistory").or_insert_with(||json!([]));
        let entries=entries.as_array_mut().ok_or(BUSY)?;
        entries.insert(0,json!({"action":action,"at":stamp}));
        entries.truncate(20);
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

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn hold_and_release_preserve_state_and_validate(){
        let mut data=json!({"schedules":[
            {"id":"s1","state":"active","revision":1},
            {"id":"s2","state":"paused","revision":1},
            {"id":"s3","state":"archived","revision":1}
        ]});
        let now=1798675200000i64;
        let (item,changed)=apply(&mut data,Some("s1"),"hold",&json!({
            "revision":1,"held":true,"holdUntil":"2026-12-31T01:00:00Z"
        }),now,&[]).unwrap();
        assert!(changed);
        assert_eq!(item["state"],"active");
        assert_eq!(item["held"],true);
        assert_eq!(item["holdUntil"],"2026-12-31T01:00:00Z");
        assert_eq!(item["revision"],2);

        // Idempotent repeat
        let (_,changed)=apply(&mut data,Some("s1"),"hold",&json!({
            "revision":2,"held":true,"holdUntil":"2026-12-31T01:00:00Z"
        }),now,&[]).unwrap();
        assert!(!changed);

        // Release clears held and removes holdUntil
        let (item,changed)=apply(&mut data,Some("s1"),"hold",&json!({
            "revision":2,"held":false
        }),now,&[]).unwrap();
        assert!(changed);
        assert_eq!(item["state"],"active");
        assert_eq!(item["held"],false);
        assert!(item.get("holdUntil").is_none());
        assert_eq!(item["revision"],3);
        assert_eq!(item["stateHistory"][0]["action"],"release");
        assert_eq!(item["stateHistory"][1]["action"],"hold");
        assert_eq!(item["stateHistory"].as_array().unwrap().len(),2);
        assert!(apply(&mut data,Some("s1"),"hold",&json!({
            "revision":3,"held":true,"holdUntil":"2020-12-31T01:00:00Z"
        }),now,&[]).is_err());

        // Paused schedule can also be held
        let (paused,changed)=apply(&mut data,Some("s2"),"hold",&json!({
            "revision":1,"held":true
        }),now,&[]).unwrap();
        assert!(changed);
        assert_eq!(paused["state"],"paused");
        assert_eq!(paused["held"],true);

        // Archived schedule rejects hold
        assert!(apply(&mut data,Some("s3"),"hold",&json!({
            "revision":1,"held":true
        }),now,&[]).is_err());

        // Invalid holdUntil rejected
        assert!(apply(&mut data,Some("s1"),"hold",&json!({
            "revision":3,"held":true,"holdUntil":"bad"
        }),now,&[]).is_err());
    }
}

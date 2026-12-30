use super::*;
pub struct Job{data:V,version:String,index:usize,result:V}
pub fn next(previous:Known,terms:Option<Vec<V>>,port:u16)->Result<(Vec<Stamp>,bool,Option<Job>,Known,sources::Ids)>{
    let mut known=Known::new();
    let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
    let mut dirs=vec![];
    let mut retry=false;
    let items=data["schedules"].as_array().ok_or(BUSY)?;
    let ids=items.iter().filter(|s|active(s)&&s["trigger"]["event"]=="agent")
        .filter_map(|s|s["trigger"]["target"].as_str().map(str::to_owned)).collect();
    let busy=prepare::busy(data["runs"].as_array().ok_or(BUSY)?);
    for (index,s) in items.iter().enumerate(){
        if !active(s){continue}
        if s["held"]==true{
            let mut item=s.clone();
            if held_skip(&mut item,now()){
                if item.get("holdUntil").and_then(ms).is_some(){retry=true}
                continue
            }
            data["schedules"][index]=item;
            return Ok((dirs,true,Some(Job{data,version,index,result:V::Null}),known,ids))
        }
        if triggers::feeds::forge(s){retry=true}
        if s["trigger"]["event"]=="agent"&&terms.is_none(){continue}
        if let Ok(paths)=triggers::feeds::watch(s,port){
            for p in paths{dirs.push((p.clone(),stamp(&p)));}
        }
        let mut key=None;
        if s["trigger"]["event"]=="file"{
            let p=PathBuf::from(s["trigger"]["target"].as_str().ok_or(BUSY)?);
            let time=stamp(&p);
            dirs.push((p.clone(),time));
            if let Some(t)=time{
                let k=(s["id"].as_str().ok_or(BUSY)?.to_owned(),s["revision"].as_u64().ok_or(BUSY)?,p,t);
                if previous.contains(&k){known.insert(k);continue}
                key=Some(k);
            }else{retry=true}
        }
        let mut item=s.clone();
        let result=match triggers::poll(&data,s,false,terms.as_deref().unwrap_or_default(),port){
            Ok(v)=>{triggers::update(&mut item,&v);v},
            Err(_)=>{
                item["eventError"]=json!("이벤트 대상을 읽지 못했습니다. 설정을 확인하세요.");
                retry=true;
                V::Null
            }
        };
        if !result["eventData"].is_null()&&busy{continue}
        if item!=*s||!result["eventData"].is_null(){
            data["schedules"][index]=item;
            return Ok((dirs,retry,Some(Job{data,version,index,result}),known,ids))
        }
        if !result.is_null() && item["eventPending"].as_array().is_none_or(Vec::is_empty){
            if let Some(k)=key{known.insert(k);}
        }
    }
    Ok((dirs,retry,None,known,ids))
}
impl Job{
    pub fn commit(self,h:&Hub,info:&V)->Result<Option<Plan>>{
        if *h.stop.borrow(){return Err(BUSY)}
        let Self{mut data,version,index,result}=self;
        let item=&mut data["schedules"][index];
        if result["eventData"].is_null(){
            let item=item.clone();
            edit::persist(h,&mut data,version,&item,vec![])?;
            return Ok(None)
        }
        let at=now();
        item["lastConsumedAt"]=json!(iso(at).map_err(|_|BUSY)?);
        let item=item.clone();
        let terms=info["terms"].as_array().ok_or(BUSY)?;
        if item["trigger"]["event"]=="agent"{triggers::verify(&item,terms,&result)?}
        if triggers::feeds::forge(&item)||matches!(item["trigger"]["event"].as_str(),Some("gpu"|"chbook")){
            triggers::feeds::verify(&item,h.port,&result)?
        }
        let reason=if item["nativeFolder"]==true||item["nativeAppKey"].is_string(){None}else{match bound::find(terms,&item["target"]){
            Err(_)=>Some("TARGET_MISSING"),
            Ok(t) if !schedule_term::idle(t)=>Some("TARGET_BUSY"),
            _=>None
        }};
        prepare::begin(h,&mut data,version,&item,terms,None,at,at,reason,Some(&result)).map(Some)
    }
}

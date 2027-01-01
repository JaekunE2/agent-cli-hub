use super::*;

pub(in crate::push) enum Source<'a>{
    Direct,
    Relay(&'a str),
    Gate(String,&'a (dyn Fn()->Option<u64>+Sync)),
}
impl Source<'_>{
    fn key(&self)->Option<String>{
        match self{
            Self::Direct=>Some("local".into()),
            Self::Relay(id)=>crate::relay::device_id(id).then(||format!("relay:{id}")),
            Self::Gate(key,_)=>Some(format!("gate:{key}")),
        }
    }
    async fn limit(&self,h:&Hub)->Option<u64>{
        match self{
            Self::Direct=>Some(u64::MAX),
            Self::Relay(id)=>crate::relay::reply_access(h,id).await,
            Self::Gate(_,check)=>check(),
        }
    }
}
pub(in crate::push) fn status(s:&Service,sub:&V,source:&Source,body:&mut V){
    let Some(key)=source.key()else{return};
    if let Ok(data)=s.data.lock(){
        body["replySupported"]=json!(true);
        body["replyUntil"]=json!(data.grants.for_owner(sub,&key,now()).map(|g|g.until));
    }
}

pub(in crate::push) async fn handle(h:&Hub,s:&Service,v:&V,source:&Source<'_>)->Reply{
    let Some(owner)=source.key()else{return denied()};
    let Some(sub)=store::validate(&v["subscription"])else{return denied()};
    let send=v["action"]=="reply";
    {
        let Ok(mut data)=s.data.lock()else{return denied()};
        if !data.devices.contains(&sub){return denied()}
        if v["action"]=="revoke-replies"{
            if data.grants.for_owner(&sub,&owner,now()).is_some(){data.grants.remove(&sub)}
            return ok(json!({"replyUntil":null}))
        }
        if !h.host.chat||v["confirmed"]!=true||send&&data.grants.for_owner(&sub,&owner,now()).is_none(){
            return denied()
        }
    }
    let Some(limit)=source.limit(h).await else{return denied()};
    if !send{
        let Ok(mut data)=s.data.lock()else{return denied()};
        let at=now();
        if v["action"]!="allow-replies"||limit<=at||!data.devices.contains(&sub){return denied()}
        return ok(json!({"replyUntil":data.grants.allow(&sub,&owner,limit,at)}))
    }
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return expired()};
    if let Source::Gate(_,check)=source{if check().is_none(){return denied()}}
    let request={
        let at=now();
        if limit<=at{return denied()}
        let Ok(mut data)=s.data.lock()else{return denied()};
        match data.claim(v,&sub,&owner,at,&terms){Ok(b)=>b,Err(e)=>return e}
    };
    let (code,Json(out))=crate::chat::run(h.clone(),"send",request,false).await;
    if code.is_success()&&out["ok"]==true{ok(json!({"accepted":true}))}
    else{error(Code::CONFLICT,"reply-check")}
}

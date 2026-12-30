use super::*;
pub(in crate::push) fn change(s:&Service,v:V)->Result<V,Reply>{
    let Some(sub)=store::validate(&v["subscription"])else{return Err(error(Code::BAD_REQUEST,"subscription"))};
    let mut data=s.data.lock().map_err(|_|unavailable())?;
    let current=data.devices.iter().find(|d|d["endpoint"]==sub["endpoint"]);
    let same=current==Some(&sub);
    let first=data.devices.is_empty();
    let endpoint=text(&sub["endpoint"]).to_owned();
    match text(&v["action"]){
        "status"=>return Ok(json!({"enabled":same})),
        "subscribe"=>{
            if v["publicKey"]!=s.signer.public{return Err(error(Code::CONFLICT,"key"))}
            if current.is_none()&&data.devices.len()>=32{return Err(error(Code::CONFLICT,"limit"))}
            if !same{
                data.change(&sub,true).ok_or_else(unavailable)?;
                if first{s.wake.notify_one()}
            }
            Ok(json!({"enabled":true}))
        }
        "unsubscribe"=>{
            if same{
                data.change(&sub,false).ok_or_else(unavailable)?;
                if let Ok(mut tests)=s.tests.lock(){tests.remove(&endpoint);}
            }
            Ok(json!({"enabled":false}))
        }
        "test"=>{
            if !same{return Err(error(Code::GONE,"expired"))}
            let mut tested=s.tests.lock().map_err(|_|unavailable())?;
            tested.retain(|_,t|t.elapsed()<Duration::from_secs(5));
            if tested.contains_key(&endpoint){return Err(error(Code::TOO_MANY_REQUESTS,"wait"))}
            tested.insert(endpoint,Instant::now());
            Ok(sub)
        }
        _=>Err(error(Code::BAD_REQUEST,"action"))
    }
}

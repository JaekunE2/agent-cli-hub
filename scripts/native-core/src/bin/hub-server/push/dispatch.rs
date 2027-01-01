use super::*;
use std::sync::atomic::{AtomicU64,Ordering};
use base64::{Engine,engine::general_purpose::URL_SAFE_NO_PAD as B64};
use sha2::{Digest,Sha256};
mod send;
static COUNTER:AtomicU64=AtomicU64::new(1);

fn register(s:&Service,d:&V,target:&str)->Option<(String,String,u64)>{
    let topic=B64.encode(Sha256::digest(target.as_bytes()))[..24].to_string();
    let key=format!("{} {topic}",text(&d["endpoint"]));
    let mut pending=s.pending.lock().ok()?;
    if pending.len()>=128&&!pending.contains_key(&key){return None}
    let id=COUNTER.fetch_add(1,Ordering::Relaxed);
    pending.insert(key.clone(),id);
    Some((topic,key,id))
}
pub(super) async fn test(s:&'static Service,d:V)->Reply{
    if send::post(s,&d,&json!({"status":"test"}),"test").await/100==2{
        ok(json!({"accepted":true}))
    }else if s.contains(&d){error(Code::BAD_GATEWAY,"delivery")}else{error(Code::GONE,"expired")}
}
pub(super) fn notify(s:&'static Service,event:V,terms:&[V]){
    let (subs,notices)={
        let Ok(mut data)=s.data.lock()else{return};
        (data.devices.clone(),data.grants.notices(&event,terms,crate::usage::millis() as u64))
    };
    for sub in subs{
        let Some((topic,key,id))=register(s,&sub,text(&event["target"]))else{continue};
        let mut body=event.clone();
        if let Some((key,until))=notices.get(text(&sub["endpoint"])){
            body["replyId"]=json!(key);
            body["replyUntil"]=json!(until);
        }
        tokio::spawn(async move{
            let current=||s.pending.lock().is_ok_and(|p|p.get(&key)==Some(&id));
            for retry in [false,true]{
                if retry{tokio::time::sleep(Duration::from_secs(15)).await}
                let Ok(_permit)=s.requests.acquire().await else{break};
                if !current()||!s.contains(&sub){break}
                let status=send::post(s,&sub,&body,&topic).await;
                if status!=0&&status<500||!current(){break}
            }
            if let Ok(mut pending)=s.pending.lock(){
                if pending.get(&key)==Some(&id){pending.remove(&key);}
            }
        });
    }
}

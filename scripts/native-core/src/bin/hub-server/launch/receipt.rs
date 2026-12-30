use super::*;
use tokio::sync::Mutex;
static LOCKS:[Mutex<()>;64]=[const{Mutex::const_new(())};64];

fn sorted(v:V)->V{
    match v{
        V::Array(a)=>V::Array(a.into_iter().map(sorted).collect()),
        V::Object(map)=>{
            let mut rows=map.into_iter().collect::<Vec<_>>();
            rows.sort_unstable_by(|a,b|a.0.cmp(&b.0));
            V::Object(rows.into_iter().map(|(k,v)|(k,sorted(v))).collect())
        }
        other=>other
    }
}
pub(super) async fn handle(h:Hub,mut b:V,start:bool,poll:bool,relay:bool)->ResultV{
    if recovery::requested(&b)&&!text(&b["recoverFollowUp"]).is_empty()&&b.get("launchId").is_none(){
        b["launchId"]=digest(json!({"recovery":sorted(b.clone()),"remote":relay}).to_string().as_bytes()).into()
    }
    if start&&b.get("launchId").is_none(){
        return host::create(h,b,None,relay).await
    }
    let id=text(&b["launchId"]);
    if !(16..=128).contains(&id.len())||!id.bytes().all(|c|c.is_ascii_alphanumeric()||b"-_".contains(&c)){
        return Err(error("INVALID_DELIVERY_ID","세션 실행 식별자를 확인하세요."))
    }
    let key=digest(id.as_bytes());
    let slot=usize::from_str_radix(&key[..2],16).unwrap()%LOCKS.len();
    let _guard=if !start&&poll{
        LOCKS[slot].try_lock().map_err(|_|(StatusCode::ACCEPTED,Json(json!({"ok":false,"code":"DELIVERY_PENDING"}))))?
    }else{LOCKS[slot].lock().await};
    let stamp=digest(json!({"input":sorted(b.clone()),"local":!relay}).to_string().as_bytes());
    let hash=digest(json!({"deliveryId":id,"stamp":stamp}).to_string().as_bytes());
    let ticket=match spawn_blocking(move||disk::begin(&key,&hash,false,start,disk::Kind::Launch)).await.map_err(|_|uncertain())?{
        Ok(t)=>t,
        Err((StatusCode::OK,Json(entry)))=>return host::replay(&h,&stamp,&entry).await,
        Err(e) if e.1.0["code"]=="DELIVERY_MISSING"=>return host::replay(&h,&stamp,&V::Null).await,
        Err(e)=>return Err(e),
    };
    let result=if ticket.pending{
        match host::replay(&h,&stamp,&V::Null).await{
            Err(e) if e.1.0["code"]=="DELIVERY_MISSING"=>return Err(uncertain()),
            Err(e)=>return Err(e),
            ok=>ok
        }
    }
        else{host::create(h,b,Some(stamp),relay).await};
    let summary=match &result{
        Ok(t)=>json!({"ok":true,"id":t["id"],"startedAt":t["startedAt"],"existing":t["existing"]==true,"recovered":t["recovered"]==true}),
        Err((_,Json(v)))=>v.clone()
    };
    let _=spawn_blocking(move||ticket.finish(&summary)).await;
    result
}

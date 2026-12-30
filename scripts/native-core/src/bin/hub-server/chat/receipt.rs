use super::*;
use tokio::{sync::Mutex,task::spawn_blocking};
// Serialize matching identifiers, not all terminals. Only pending work holds locks.
static LOCKS:[Mutex<()>;128]=[const{Mutex::const_new(())};128];
fn fingerprint(body:&V,kind:disk::Kind)->Option<String>{
    let mut fields=body.as_object()?.iter().collect::<Vec<_>>();
    if fields.len()>40||fields.iter().any(|(k,v)|!k.is_ascii()||v.is_object()||
        v.as_array().is_some_and(|a|a.iter().any(|i|!i.is_string()))||v.is_f64()){return None}
    fields.sort_unstable_by_key(|(k,_)|*k);
    let sorted:serde_json::Map<String,V>=fields.into_iter().map(|(k,v)|(k.clone(),v.clone())).collect();
    let mut data=kind.prefix().as_bytes().to_vec();
    serde_json::to_writer(&mut data,&sorted).ok()?;
    Some(digest(&data))
}
pub(super) async fn handle(h:Hub,b:V,op:&str,poll:bool)->Reply{
    let send=matches!(op,"send"|"console-send");
    let kind=if matches!(op,"console-receipt"|"console-send"){disk::Kind::Console}else{disk::Kind::Terminal};
    let Some(id)=b["deliveryId"].as_str().filter(|s|(16..=128).contains(&s.len())&&
        s.bytes().all(|c|c.is_ascii_alphanumeric()||b"-_".contains(&c)))else{
        return fail("INVALID_DELIVERY_ID","전송 식별자를 확인하세요.")
    };
    let key=digest(id.as_bytes());
    let compact=b.get("receiptDigest").is_some();
    let hash=if compact{
        b["receiptDigest"].as_str().filter(|v|!send&&poll&&b.as_object().unwrap().len()==2&&
            v.len()==64&&v.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())).map(str::to_owned)
    }else{fingerprint(&b,kind)};
    let Some(hash)=hash else{return fail("INVALID_RECEIPT","전송 확인 정보가 올바르지 않습니다.")};
    let slot=usize::from_str_radix(&key[..2],16).unwrap()%LOCKS.len();
    let _lease=if poll&&!send{
        let Ok(lease)=LOCKS[slot].try_lock()else{
            return (StatusCode::ACCEPTED,Json(json!({"ok":false,"code":"DELIVERY_PENDING"})))
        };
        lease
    }else{LOCKS[slot].lock().await};
    let name=key.clone();
    let proof=if compact{hash.clone()}else{digest(format!("receipt-v1:{}{hash}",kind.prefix()).as_bytes())};
    let ticket=match spawn_blocking(move||disk::begin(&name,&hash,compact,send,kind)).await{
        Ok(Ok(t))=>t,Ok(Err(result))=>return result,Err(_)=>return unknown()
    };
    let b=if kind==disk::Kind::Console{
        if ticket.pending{return unknown()}
        match console::bind(&h,b).await{
            Ok(v)=>v,
            Err(e)=>{
                let result=e.1.0.clone();
                let _=spawn_blocking(move||ticket.finish(&result)).await;
                return e
            }
        }
    }else{b};
    let reply=if ticket.pending{
        let mut probe=json!({"id":b["id"],"expectedStartedAt":b["expectedStartedAt"],"_queueId":format!("delivery-{key}")});
        if let Some(sid)=b.get("expectedSessionId"){probe["expectedSessionId"]=sid.clone()}
        let operation=if compact{probe["_proof"]=json!(proof);"probe-compact"}else{"probe"};
        let mut found=dispatch::request(h,operation,probe,None).await;
        if found.1.0["ok"]!=true{return unknown()}
        found.1.0["replayed"]=json!(true);
        found
    }else{dispatch::request(h,"send",b,Some((key,proof))).await};
    let result=reply.1.0.clone();
    let _=spawn_blocking(move||ticket.finish(&result)).await;
    reply
}

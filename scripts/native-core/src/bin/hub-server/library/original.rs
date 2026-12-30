use super::*;
use base64::{Engine,engine::general_purpose::STANDARD};
use std::{collections::HashMap,sync::{Mutex,LazyLock},time::{Instant,Duration}};
mod transfer;
pub(super) use transfer::{save,read,split};
const ERROR:&str="원본 전송이 만료되었거나 크기가 맞지 않습니다. 다시 선택하세요.";
const MB:usize=1<<20;
const TTL:Duration=Duration::from_secs(180);
struct Upload{binding:String,bytes:Vec<u8>,at:Instant}
static PENDING:LazyLock<Mutex<HashMap<String,Upload>>>=LazyLock::new(Default::default);

fn expire(id:String){
    tokio::spawn(async move{
        let mut next=TTL;
        loop{
            tokio::time::sleep(next).await;
            let Ok(mut uploads)=PENDING.lock()else{return};
            let Some(u)=uploads.get(&id)else{return};
            next=TTL.saturating_sub(u.at.elapsed());
            if next.is_zero(){uploads.remove(&id);return}
        }
    });
}
pub(super) fn chunk(b:&Value)->Output{
    let input=text(&b["chunk"]);
    if input.is_empty()||input.len()>1400000{return Err(ERROR.into())}
    let part=STANDARD.decode(input).map_err(|_|ERROR)?;
    if part.is_empty()||part.len()>MB{return Err(ERROR.into())}
    let mut uploads=PENDING.lock().map_err(|_|BAD)?;
    uploads.retain(|_,v|v.at.elapsed()<TTL);
    let id=if b["upload"].is_null()||b["upload"]==""{
        if b["offset"]!=0||uploads.len()>=4{return Err(ERROR.into())}
        let id=crate::schedule_write::new_uuid().map_err(|_|BAD)?;
        uploads.insert(id.clone(),Upload{binding:text(&b["binding"]).to_owned(),bytes:vec![],at:Instant::now()});
        expire(id.clone());
        id
    }else{text(&b["upload"]).to_owned()};
    let data=uploads.get_mut(&id).ok_or(ERROR)?;
    if b["binding"]!=data.binding||b["offset"]!=data.bytes.len()||data.bytes.len()+part.len()>24*MB{
        return Err(ERROR.into())
    }
    data.bytes.extend(part);
    data.at=Instant::now();
    Ok(json!({"upload":id,"size":data.bytes.len()}))
}

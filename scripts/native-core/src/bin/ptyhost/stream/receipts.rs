use super::*;
pub use crate::stream_receipts::Recent;
use crate::stream_receipts::{self,Entry,MISSING};
type Request=Option<Entry>;
fn key(b:&V)->Result<&str,Reply>{
    b["inputId"].as_str().filter(|s|stream_receipts::valid(s))
        .ok_or_else(||conflict("INVALID_DELIVERY_ID"))
}
fn receipt(id:&str,success:bool)->Reply{
    if success{(200,json!({"ok":true,"inputId":id}))}else{conflict("INPUT_FAILED")}
}
pub fn request(b:&V)->Result<Request,Reply>{
    if b.get("cols").is_some()||b.get("rows").is_some(){
        if b.get("data").is_some()||b.get("inputId").is_some()||
            !["cols","rows"].iter().all(|k|b[*k].as_u64().is_some_and(|n|(1..=1000).contains(&n))){
            return Err(fail(400,"Invalid resize"))
        }
        return Ok(None)
    }
    let data=b["data"].as_str().filter(|s|!s.is_empty()&&s.encode_utf16().count()<=400000)
        .ok_or_else(||conflict("INPUT_FAILED"))?;
    if b.get("inputId").is_none(){return Ok(None)}
    let id=key(b)?;
    stream_receipts::entry(id,data).map(Some).map_err(conflict)
}
pub fn replay(t:&Term,request:&Request)->Option<Reply>{
    let (id,hash)=request.as_ref()?;
    match t.recent.lookup(id,Some(hash)){
        MISSING=>None,
        "OK"=>Some(receipt(id,true)),
        code=>Some(conflict(code))
    }
}
pub fn record(t:&mut Term,request:Request,success:bool)->Reply{
    let Some(entry)=request else{return if success{ok(true)}else{conflict("INPUT_FAILED")}};
    let id=entry.0.clone();
    // Atomic with the PTY queue write under the same host lock.
    t.recent.reserve(entry);
    t.recent.finish(&id,success);
    receipt(&id,success)
}
mod output;
pub use output::read;

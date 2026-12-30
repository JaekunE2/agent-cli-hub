use super::*;
use std::sync::{Weak,Arc,Mutex};
pub(crate) struct Scope{term:String,sid:String,exclusive:bool}
pub(crate) type Sidechat=Arc<Scope>;
static ACTIVE:Mutex<Vec<Weak<Scope>>>=Mutex::new(Vec::new());

fn reserve(input:&V,exclusive:bool)->Option<Sidechat>{
    let id=&input[if exclusive{"id"}else{"termId"}];
    let mut term=id.as_u64().map(|v|v.to_string()).unwrap_or_else(||text(id).to_owned());
    let raw=text(&input["sessionId"]);
    if let Some(alias)=raw.strip_prefix("term:").and_then(|s|s.split(':').next()){
        if !term.is_empty()&&term!=alias{return None}
        term=alias.into();
    }
    let sid=raw.strip_prefix("sid:").unwrap_or(raw).to_owned();
    let mut active=ACTIVE.lock().ok()?;
    active.retain(|v|v.strong_count()>0);
    if active.iter().filter_map(Weak::upgrade).any(|v|(exclusive||v.exclusive)&&
        (!term.is_empty()&&v.term==term||!sid.is_empty()&&v.sid==sid)){return None}
    let lease=Arc::new(Scope{term,sid,exclusive});
    active.push(Arc::downgrade(&lease));
    Some(lease)
}
pub(crate) fn reserve_sidechat(input:&V)->Option<Sidechat>{reserve(input,false)}
pub(super) fn retire(t:&V)->Result<Sidechat>{
    reserve(t,true).ok_or_else(||skip("이 대화에서 사이드 채팅이나 종료 요청을 처리 중입니다."))
}
#[test]
fn same_scope_only(){
    let alias=reserve_sidechat(&json!({"sessionId":"term:82"})).unwrap();
    assert!(retire(&json!({"id":"82"})).is_err());
    drop(alias);
    let job=reserve_sidechat(&json!({"termId":87,"sessionId":"same"})).unwrap();
    assert!(retire(&json!({"id":"87"})).is_err());
    let t=json!({"id":"88","sessionId":"same"});
    assert!(retire(&t).is_err());
    assert!(retire(&json!({"id":"88"})).is_ok());
    drop(job);
    let _lease=retire(&t).unwrap();
    assert!(reserve_sidechat(&json!({"termId":"88"})).is_none());
}

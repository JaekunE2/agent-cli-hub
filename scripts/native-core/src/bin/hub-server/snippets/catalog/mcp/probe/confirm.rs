use super::*;
use std::time::{Duration,Instant};
type Tickets=HashMap<String,(Instant,[u8;32])>;
static TICKETS:LazyLock<Mutex<Tickets>>=LazyLock::new(Mutex::default);
pub(super) const DENIED:Fail=(Code::FORBIDDEN,"허브 PC에서 실행 정보를 확인한 뒤 다시 요청하세요.");

pub(super) fn pending(b:&V)->R<()>{
    if b["confirmed"]==true&&TICKETS.lock().map_err(|_|IO)?.get(s(b,"proof"))
        .is_some_and(|(at,_)|at.elapsed()<Duration::from_secs(90)){return Ok(())}
    Err(DENIED)
}

pub(super) fn approve(b:&V,root:&Path,n:&str,cfg:&V,plan:Option<&stdio::Plan>)->R<Option<V>>{
    let digest=stamp(&json!([root,n,stamp(cfg),plan.map(|v|&v.identity)]));
    let mut pending=TICKETS.lock().map_err(|_|IO)?;
    pending.retain(|_,(at,_)|at.elapsed()<Duration::from_secs(90));
    if b["preview"]==true{
        if pending.len()>=48{return Err((Code::TOO_MANY_REQUESTS,"진행 중인 확인을 마쳐 주세요."))}
        let proof=crate::schedule_write::new_uuid().map_err(|_|IO)?;
        pending.insert(proof.clone(),(Instant::now(),digest));
        let label=plan.map_or("허브 PC의 로컬 HTTP 서버에 초기 연결",|p|p.label);
        return Ok(Some(json!({"ok":true,"preview":{"label":label,"proof":proof}})))
    }
    if b["confirmed"]==true&&pending.remove(s(b,"proof")).is_some_and(|(_,hash)|hash==digest){
        Ok(None)
    }else{Err(DENIED)}
}
#[test]
fn tickets_are_bound_and_consumed(){
    let path=Path::new("demo");
    let cfg=json!({"url":"http://127.0.0.1"});
    let ticket=||{
        let v=approve(&json!({"preview":true}),path,"test",&cfg,None).unwrap().unwrap();
        json!({"confirmed":true,"proof":v["preview"]["proof"]})
    };
    let b=ticket();
    assert!(approve(&b,path,"test",&cfg,None).unwrap().is_none());
    assert!(approve(&b,path,"test",&cfg,None).is_err());
    assert!(approve(&ticket(),path,"test",&V::Null,None).is_err());
    assert!(approve(&ticket(),path,"other",&cfg,None).is_err());
}

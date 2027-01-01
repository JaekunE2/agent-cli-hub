use super::*;
use std::{sync::LazyLock,time::{Duration,Instant}};
static TICKETS:LazyLock<Mutex<HashMap<String,(Instant,String)>>>=LazyLock::new(Mutex::default);
const TTL:Duration=Duration::from_secs(120);
pub(in crate::snippets::catalog::dispatch) fn issue(stamp:String)->R<String>{
    let mut tickets=TICKETS.lock().map_err(|_|IO)?;
    tickets.retain(|_,(time,_)|time.elapsed()<TTL);
    if tickets.len()>=32{return Err((Code::TOO_MANY_REQUESTS,"진행 중인 확인을 마치고 다시 시도하세요."))}
    let key=crate::schedule_write::new_uuid().map_err(|_|IO)?;
    tickets.insert(key.clone(),(Instant::now(),stamp));
    Ok(key)
}
pub(in crate::snippets::catalog::dispatch) fn consume(key:&str,stamp:&str)->R<()>{
    if TICKETS.lock().map_err(|_|IO)?.remove(key)
        .is_some_and(|(time,s)|time.elapsed()<TTL && s==stamp){return Ok(())}
    Err((Code::CONFLICT,"설정 또는 원본이 변경됐거나 확인이 만료됐습니다. 다시 확인하세요."))
}

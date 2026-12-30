use super::*;
use std::{sync::Mutex,time::{Duration,Instant}};

#[derive(Default)]
pub(super) struct Ticket(Mutex<Option<(Instant,String)>>);
impl Ticket {
    fn take(&self,code:&str)->bool{
        let Ok(mut slot)=self.0.lock() else{return false};
        if !slot.as_ref().is_some_and(|(at,key)|at.elapsed()<Duration::from_secs(30)&&same(code,key)){
            return false
        }
        *slot=None;
        true
    }
}

pub async fn issue(State(h):State<Hub>,headers:HeaderMap)->Response{
    if !same(value(&headers,"x-token"),&h.auth.token){return StatusCode::FORBIDDEN.into_response()}
    let Ok(code)=random() else{return StatusCode::INTERNAL_SERVER_ERROR.into_response()};
    let Ok(mut slot)=h.auth.launch.0.lock() else{return StatusCode::INTERNAL_SERVER_ERROR.into_response()};
    *slot=Some((Instant::now(),code.clone()));
    ([("cache-control","no-store")],Json(json!({"launch":code}))).into_response()
}

pub(super) fn redeem(h:&Hub,code:&str)->Response{
    if !h.auth.launch.take(code){return StatusCode::UNAUTHORIZED.into_response()}
    let mut out=([("cache-control","no-store"),("referrer-policy","no-referrer")],
        axum::response::Redirect::to("/")).into_response();
    attach(h,&mut out);
    out
}

#[test]
fn single_use_and_expiry(){
    let t=Ticket::default();
    *t.0.lock().unwrap()=Some((Instant::now(),"valid".into()));
    assert!(!t.take("wrong"));
    assert!(t.take("valid"));
    assert!(!t.take("valid"));
    *t.0.lock().unwrap()=Some((Instant::now()-Duration::from_secs(31),"expired".into()));
    assert!(!t.take("expired"));
}

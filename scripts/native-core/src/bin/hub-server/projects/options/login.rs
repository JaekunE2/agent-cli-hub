use super::*;
use std::time::{Duration,Instant};

// Only the login confirmed by the latest successful dashboard refresh may be reused.
// Keep it out of quota diagnostics, relay feeds and fallback account selection.
static CURRENT:Mutex<Option<(Instant,String)>>=Mutex::new(None);
fn selected(rows:&[V])->Option<String>{
    let mut active=rows.iter().filter(|r|r["active"]==true);
    let first=active.next()?;
    let account=first["id"].as_str()?;
    let email=account.strip_prefix("agyswap:")?;
    if active.next().is_some()||first["email"]!=email||account.len()>128||email.starts_with('-')||
        !email.contains('@')||!email.bytes().all(|b|b.is_ascii_alphanumeric()||b"._+-@".contains(&b)){
        return None
    }
    Some(account.into())
}
pub(crate) fn observe(rows:&[V]){
    if let Ok(mut state)=CURRENT.lock(){
        *state=selected(rows).map(|value|(Instant::now(),value));
    }
}
pub(crate) fn current()->Option<String>{
    let state=CURRENT.lock().ok()?;
    let (at,key)=state.as_ref()?;
    (at.elapsed()<Duration::from_secs(90)).then(||key.clone())
}
pub(crate) fn matches(agent:&str,id:&str)->bool{
    agent=="agy"&&id.starts_with("agyswap:")&&current().as_deref()==Some(id)
}
#[test]
fn project_login_matches_only_one_confirmed_account(){
    let a=json!({"active":true,"id":"agyswap:one@example.test","email":"one@example.test"});
    let b=json!({"active":true,"id":"agyswap:two@example.test","email":"two@example.test"});
    let mut c=b.clone();c["active"]=false.into();
    assert_eq!(selected(&[a.clone(),c]).as_deref(),a["id"].as_str());
    assert_eq!(selected(&[a,b]),None);
    assert_eq!(selected(&[]),None);
    assert_eq!(selected(&[json!({"active":true,"id":"agyswap:one@example.test","email":"other@example.test"})]),None);
}

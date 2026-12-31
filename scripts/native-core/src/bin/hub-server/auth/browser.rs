use super::*;
use hmac::{Hmac,KeyInit,Mac};
use sha2::Sha256;
use std::time::{SystemTime,UNIX_EPOCH};

const DAY:u64=86400;
fn now()->u64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs()}
fn sign(key:&Keys,data:&str)->String{
    let mut mac=Hmac::<Sha256>::new_from_slice(key.token.as_bytes()).expect("HMAC key");
    mac.update(b"hub-local-browser-v1\0");
    mac.update(data.as_bytes());
    crate::hex(&mac.finalize().into_bytes())
}
fn issue(key:&Keys,at:u64)->io::Result<String>{
    let data=format!("{at}.{}",random()?);
    Ok(format!("{data}.{}",sign(key,&data)))
}
fn valid(key:&Keys,value:&str,at:u64)->bool{
    if value.len()>150{return false}
    let Some((data,signature))=value.rsplit_once('.')else{return false};
    let Some((stamp,nonce))=data.split_once('.')else{return false};
    let Ok(start)=stamp.parse::<u64>()else{return false};
    nonce.len()==64&&start<=at&&at-start<DAY&&same(signature,&sign(key,data))
}
pub(super) fn create(key:&Keys)->io::Result<String>{issue(key,now())}
pub(super) fn accepts(key:&Keys,headers:&HeaderMap)->bool{
    let at=now();
    value(headers,"cookie").split(';').any(|s|
        s.trim().strip_prefix("hub_tok=").is_some_and(|v|valid(key,v,at)))
}
#[test]
fn restart_expiry_and_rotation(){
    let key=Keys::synthetic();
    let cookie=issue(&key,1000).unwrap();
    let mut next=Keys::synthetic();
    assert!(!valid(&next,&cookie,1001));
    next.token=key.token.clone();
    assert!(valid(&next,&cookie,1001));
    assert!(!valid(&next,&cookie,1000+DAY));
    assert!(!valid(&next,&cookie.replacen("1000.","1001.",1),1002));
}

use super::*;
mod key;
mod account;
pub(super) use key::{read,rotate};
pub(super) use account::{configure,sign_in};
const TTL:u64=2_592_000_000;
const UNAUTHORIZED:Error=(Code::UNAUTHORIZED,"피클 로그인이 필요합니다.");
const LIMIT:Error=(Code::TOO_MANY_REQUESTS,"로그인 시도 제한을 초과했습니다. 잠시 후 다시 시도하세요.");
fn cookie(h:&HeaderMap)->Option<String>{
    let token=header(h,"cookie").split(';').find_map(|s|s.trim().strip_prefix("pk_s="))?;
    if token.len()!=43||!token.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'_'||b==b'-'){return None}
    Some(URL.encode(Sha256::digest(token.as_bytes())))
}
fn fresh(t:&V)->bool{t.as_u64().is_some_and(|v|now().checked_sub(v).is_some_and(|age|age<TTL))}
pub(super) fn logout(h:&HeaderMap)->Result<()>{
    let Some(k)=cookie(h)else{return Ok(())};
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let f=file("login.json")?;
    let Some(mut v)=f.read()?else{return Ok(())};
    if let Some(m)=v["sessions"].as_object_mut(){
        if m.remove(&k).is_some(){f.save(&v)?}
    }
    Ok(())
}
pub(super) fn verify(h:&HeaderMap,first:&str)->Result<bool>{
    let key=key::read()?;
    if eq(first,&key){return Ok(true)}
    let a=header(h,"authorization");
    if a.strip_prefix("Bearer ").is_some_and(|s|eq(&key,s)){return Ok(false)}
    if let Some(k)=cookie(h){
        let v=data("login.json")?;
        if !text(&v["user"]).is_empty()&&fresh(&v["sessions"][&k]){return Ok(false)}
    }
    if let Some(b)=a.strip_prefix("Basic ").filter(|s|s.len()<=4096){
        let decoded=String::from_utf8(STANDARD.decode(b).map_err(|_|UNAUTHORIZED)?).map_err(|_|UNAUTHORIZED)?;
        let (name,pass)=decoded.split_once(':').ok_or(UNAUTHORIZED)?;
        account::sign_in(name,pass,false)?;
        return Ok(false)
    }
    Err(UNAUTHORIZED)
}

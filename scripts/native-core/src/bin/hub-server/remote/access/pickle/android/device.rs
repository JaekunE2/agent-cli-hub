use super::*;
use std::net::{Ipv4Addr,SocketAddrV4};
pub(super) struct Device{
    pub id:String,
    pub label:String,
    pub addr:SocketAddrV4,
    pub socks:Option<SocketAddrV4>,
    pub key:String,
    pub stamp:String,
    pub scope:String
}
pub(super) fn id(s:&str)->bool{
    !s.is_empty()&&s.len()<=40&&s.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-'))
}
fn address(s:&str,proxy:bool)->Result<SocketAddrV4>{
    let s=s.strip_prefix("localhost:").map_or_else(||s.to_owned(),|n|format!("127.0.0.1:{n}"));
    let addr=s.parse::<SocketAddrV4>().map_err(|_|INVALID)?;
    let ip=*addr.ip();
    let [a,b,..]=ip.octets();
    let private=ip.is_private()||a==100&&(64..=127).contains(&b);
    if addr.port()<1024||matches!(addr.port(),7777|7779|7792|7794|7795|7796)||
        ip!=Ipv4Addr::LOCALHOST&&(proxy||!private){return Err(DENY)}
    Ok(addr)
}
pub(super) fn load(d:&V,i:usize,grants:&V)->Result<Device>{
    let addr=address(text(&d["target"]),false)?;
    let socks=match text(&d["socks"]){""=>None,s=>Some(address(s,true)?)};
    let key=text(&d["token"]).to_owned();
    if key.len()>4096||key.bytes().any(|c|!c.is_ascii_graphic())||key.is_empty()&&!addr.ip().is_loopback(){return Err(DENY)}
    let name=text(&d["id"]);
    let name=if name.is_empty(){if i==0{"device".into()}else{format!("d{i}")}}else{name.to_owned()};
    if !id(&name)||matches!(&*name,"api"|"guide"|"devices"|"approve"){return Err(INVALID)}
    let mut label=clean(text(&d["label"]),70);
    if label.is_empty(){label=name.clone()}
    let stamp=crate::hex(&Sha256::digest(json!([name,addr,socks,key]).to_string()));
    let g=&grants[&name];
    let scope=if g["stamp"]==stamp{match text(&g["scope"]){
        "remote" if !key.is_empty()=>"remote","local"=>"local",_=>"off"
    }}else{"off"};
    Ok(Device{id:name,label,addr,socks,key,stamp,scope:scope.to_string()})
}
#[cfg(test)]mod tests;

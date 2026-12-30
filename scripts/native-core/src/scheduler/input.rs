use super::*;
use crate::schedule::input;
#[napi]
pub fn schedule_input(op:String,raw:String)->Option<Vec<String>>{
    let Ok(v)=serde_json::from_str::<V>(&raw)else{return Some(vec!["INVALID_JSON".into(),"Invalid JSON body".into()])};
    input::check(&op,&v).err().map(|(code,msg)|vec![code.into(),msg.into()])
}
#[napi]
pub fn local_request(ip:String,port:u32,host:String,keys:Vec<String>)->bool{
    (1..=65535).contains(&port)&&matches!(ip.as_str(),"127.0.0.1"|"::1"|"::ffff:127.0.0.1")&&
        ["127.0.0.1","localhost","[::1]"].iter().any(|h|host==format!("{h}:{port}"))&&
        !keys.iter().any(|k|input::proxy(&k.to_ascii_lowercase()))
}

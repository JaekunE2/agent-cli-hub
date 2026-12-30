use hmac::{Hmac,KeyInit,Mac};
use std::{sync::OnceLock,collections::VecDeque};

pub type Entry=(String,[u8;32]);
#[derive(Default)]
pub struct Recent(VecDeque<(Entry,Option<bool>)>);
pub const FAILED:&str="INPUT_FAILED";
pub const MISSING:&str="DELIVERY_MISSING";
pub fn valid(id:&str)->bool{
    id.len()==32&&id.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())
}
pub fn entry(id:&str,data:&str)->Result<Entry,&'static str>{
    if !valid(id){return Err("INVALID_DELIVERY_ID")}
    static SECRET:OnceLock<[u8;32]>=OnceLock::new();
    if SECRET.get().is_none(){
        let mut bytes=[0;32];
        getrandom::fill(&mut bytes).map_err(|_|FAILED)?;
        let _=SECRET.set(bytes);
    }
    let mut mac=Hmac::<sha2::Sha256>::new_from_slice(SECRET.get().unwrap()).unwrap();
    mac.update(data.as_bytes());
    Ok((id.into(),mac.finalize().into_bytes().into()))
}
impl Recent{
    pub fn lookup(&self,id:&str,hash:Option<&[u8;32]>)->&'static str{
        let Some(((_,prior),sent))=self.0.iter().find(|((key,_),_)|key==id)else{return MISSING};
        if hash.is_some_and(|v|v!=prior){return "DELIVERY_CONFLICT"}
        match sent{Some(true)=>"OK",Some(false)=>FAILED,None=>"DELIVERY_PENDING"}
    }
    pub fn reserve(&mut self,key:Entry)->&'static str{
        let status=self.lookup(&key.0,Some(&key.1));
        if status!=MISSING{return status}
        if self.0.len()>=128{
            let Some(i)=self.0.iter().position(|(_,v)|v.is_some())else{return FAILED};
            self.0.remove(i);
        }
        self.0.push_back((key,None));
        "SEND"
    }
    pub fn finish(&mut self,id:&str,ok:bool){
        if let Some((_,state))=self.0.iter_mut().rev().find(|((k,_),_)|k==id){
            if state.is_none(){*state=Some(ok)}
        }
    }
}

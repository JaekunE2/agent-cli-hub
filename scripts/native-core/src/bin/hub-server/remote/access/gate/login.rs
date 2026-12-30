use super::*;
mod page;
mod unlock;
#[derive(Default)]
pub(in crate::remote::access) struct Login{
    pub origin:String,pub code:String,pub ready:bool,pub expires:Option<u64>,
    pub checking:String,pub retry_at:Option<u64>,pub issue:&'static str,
    sessions:Vec<String>,tokens:Vec<(String,u64)>,failures:u8,
}
fn digits()->Result<String>{
    let mut b=[0;4];
    loop{
        getrandom::fill(&mut b).map_err(|_|IO)?;
        let n=u32::from_le_bytes(b);
        if n<4_230_000_000{return Ok((n%90_000_000+10_000_000).to_string())}
    }
}
impl Login{
    pub(super) fn new(mode:Mode,origin:String)->Result<Self>{
        let ready=mode!=Mode::Quick;
        Ok(Self{origin,ready,code:if ready{String::new()}else{digits()?},..Self::default()})
    }
    pub(super) fn clear(&mut self){
        self.ready=false;self.sessions.clear();self.tokens.clear();self.code.clear();
    }
    pub(in crate::remote::access) fn expired(&self)->bool{self.expires.is_some_and(|v|now()>=v)}
    pub(super) fn valid(&self,h:&HeaderMap,write:bool)->bool{
        if self.expired()||self.origin.is_empty(){return false}
        let scheme=if self.origin.starts_with("https://"){"https"}else{"http"};
        let host=header(h,"host");
        !host.is_empty()&&self.origin==format!("{scheme}://{host}")&&
            (!write&&!h.contains_key("origin")||header(h,"origin")==self.origin)
    }
    pub(super) fn allowed(&self,h:&HeaderMap)->bool{
        self.ready&&!self.expired()&&header(h,"cookie").split(';').any(|v|
            self.sessions.iter().any(|c|eq(v.trim(),c)))
    }
    pub(in crate::remote::access) fn link(&mut self)->Result<String>{
        if !self.ready||self.expired(){return Err(IO)}
        let t=secret()?;
        self.tokens.retain(|(_,at)|*at>now());
        if self.tokens.len()>=12{self.tokens.remove(0);}
        self.tokens.push((t.clone(),now()+300000));
        Ok(format!("{}/?t={t}",self.origin))
    }
}

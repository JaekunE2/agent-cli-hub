use super::*;
impl Login{
    fn redeem(&mut self,query:&str)->bool{
        let Some(code)=query.strip_prefix("t=")else{return false};
        let i=self.tokens.iter().position(|(v,t)|*t>now()&&eq(v,code));
        if let Some(i)=i{self.tokens.remove(i);true}else{false}
    }
    fn attempt(&mut self,data:&[u8])->bool{
        if data.len()==13&&eq(std::str::from_utf8(data).unwrap_or(""),&format!("code={}",self.code)){
            self.code.clear();
            return true
        }
        self.failures+=1;
        if self.failures>=5{
            self.issue="인증 5회 실패로 종료했습니다.";
            self.clear()
        }
        false
    }
    pub(in crate::remote::access::gate) fn challenge(&mut self,g:&Gate,m:&Method,u:&Uri,b:&[u8])->Response{
        let denied=Code::FORBIDDEN.into_response();
        if g.mode!=Mode::Quick{
            if self.ready&&m==Method::GET&&u.path()=="/"&&self.redeem(u.query().unwrap_or("")){
                return self.grant()
            }
            return denied
        }
        if m==Method::GET&&u=="/"&&!self.code.is_empty(){return page::page(g,false)}
        if !self.ready||self.code.is_empty()||m!=Method::POST||u!="/unlock"{return denied}
        if b.len()>64{return Code::PAYLOAD_TOO_LARGE.into_response()}
        if self.attempt(b){return self.grant()}
        if self.failures>=5{
            g.stop.send_replace(true);
            return (Code::FORBIDDEN,self.issue).into_response()
        }
        page::page(g,true)
    }
}
#[cfg(test)]
#[test]
fn single_use_and_limit(){
    let mut l=Login::new(Mode::Quick,String::new()).unwrap();
    assert_eq!(l.code.len(),8);
    let v=format!("code={}",l.code);
    assert!(l.attempt(v.as_bytes()));
    assert!(!l.attempt(v.as_bytes()));
    for _ in 1..5{assert!(!l.attempt(b"bad"))}
    assert_eq!(l.failures,5);
    assert!(!l.ready);
    let mut l=Login::new(Mode::Private,"http://192.168.1.1".into()).unwrap();
    let link=l.link().unwrap();
    let (_,q)=link.split_once('?').unwrap();
    assert!(l.redeem(q));
    assert!(!l.redeem(q));
}

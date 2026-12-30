use super::*;
mod admin;
#[cfg(test)]pub(super) use admin::dispatch as test_manage;
mod protocol;
mod web;
mod storage;
pub(super) use admin::run as manage;
pub(super) use web::serve;
struct Inbox{
    bird:bool,
    key:String,
    item:V,
    seen:u64,
}
impl Inbox{
    fn pending(&self)->bool{
        self.item["until"].as_u64().is_some_and(|v|v>now())&&self.item["reply"].is_null()
    }
    fn read(&mut self)->V{
        self.seen=now();
        if !self.pending(){return V::Null}
        self.item["read"]=true.into();
        json!({"id":self.item["id"],"text":self.item["text"]})
    }
    fn answer(&mut self,v:&V)->Result<V>{
        let t=text(&v["text"]).trim();
        if !self.pending()||self.item["read"]!=true||text(&v["id"]).is_empty()||self.item["id"]!=v["id"]{
            return Err(COLLISION)
        }
        if t.is_empty()||t.chars().count()>6000{return Err(INVALID)}
        self.item["reply"]=t.into();
        Ok(json!({"ok":true}))
    }
}
#[cfg(test)]
#[test]
fn reply_requires_read_exact_id_and_open_turn(){
    let mut a=Inbox{bird:true,key:String::new(),seen:0,item:json!({"id":"task","text":"input","until":now()+10000})};
    let v=json!({"id":"task","text":"reply"});
    assert!(a.answer(&v).is_err());
    assert_eq!(a.read()["id"],"task");
    assert!(a.answer(&json!({"id":"other","text":"reply"})).is_err());
    assert!(a.answer(&v).is_ok());
    assert!(a.answer(&v).is_err());
    assert!(a.read().is_null());
}

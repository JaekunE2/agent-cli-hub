use serde_json::{json,Value};
#[derive(Default)]
pub struct Patch{
    previous:Option<String>,
    at:u64,
}
impl Patch{
    pub fn answer(&mut self,text:String,at:u64,delta:bool)->Option<Value>{
        let last=self.previous.as_deref().unwrap_or("");
        if self.previous.is_some()&&last==text&&at==self.at{return None}
        let frame=if delta&&at==self.at&&!last.is_empty()&&text.starts_with(last){
            json!({"type":"answer","at":at,"offset":last.encode_utf16().count(),"delta":&text[last.len()..]})
        }else{
            json!({"type":"answer","at":at,"text":text})
        };
        self.at=at;
        self.previous=Some(text);
        Some(frame)
    }
    pub fn preview(&mut self,text:String,exit:Option<u32>)->Option<Value>{
        let last=self.previous.as_deref().unwrap_or("");
        if self.previous.is_some()&&last==text&&exit.is_none(){return None}
        let mut frame=json!({"type":"preview","exited":exit});
        let mut front=0;
        for (a,b) in last.chars().zip(text.chars()){
            if a!=b{break}
            front+=a.len_utf8();
        }
        let mut back=0;
        for (a,b) in last[front..].chars().rev().zip(text[front..].chars().rev()){
            if a!=b{break}
            back+=a.len_utf8();
        }
        let from=last[..front].encode_utf16().count();
        if from+last[last.len()-back..].encode_utf16().count()>40{
            frame["from"]=json!(from);
            frame["to"]=json!(last[..last.len()-back].encode_utf16().count());
            frame["text"]=json!(&text[front..text.len()-back]);
        }else{frame["text"]=json!(text)}
        self.previous=Some(text);
        Some(frame)
    }
}
#[test]
fn offsets(){
    let mut p=Patch::default();
    p.answer("😀가".into(),1,true);
    assert!(p.answer("😀가".into(),1,true).is_none());
    assert_eq!(p.answer("😀가나".into(),1,true).unwrap()["offset"],3);
    assert_eq!(p.answer("😀가나다".into(),2,true).unwrap()["text"],"😀가나다");
    let prefix="😀".repeat(25);
    p.preview(format!("{prefix}A끝"),None);
    assert_eq!(p.preview(format!("{prefix}B끝"),None).unwrap()["from"],50);
}

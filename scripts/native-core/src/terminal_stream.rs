use crate::{answer,text_patch::Patch};
use napi_derive::napi;

#[napi]
pub fn answer_fragment(lines:Vec<String>,agent:String)->String{
    if !matches!(agent.as_str(),"claude"|"codex"){return String::new()}
    answer::fragment(&lines[lines.len().saturating_sub(80)..],&agent)
}

#[napi]
pub struct TerminalStream{patch:Patch}

#[napi]
impl TerminalStream{
    #[napi(constructor)]
    pub fn new()->Self{Self{patch:Patch::default()}}
    #[napi]
    pub fn answer(&mut self,lines:Vec<String>,agent:String,at:i64,delta:bool)->Option<String>{
        let text=answer_fragment(lines,agent);
        self.patch.answer(text,at.try_into().ok()?,delta).map(|v|v.to_string())
    }
    #[napi]
    pub fn preview(&mut self,lines:Vec<String>,exit:Option<u32>)->Option<String>{
        self.patch.preview(lines.join("\n").trim_end().to_owned(),exit).map(|v|v.to_string())
    }
}
#[napi]
pub struct StreamReceipts{rows:crate::stream_receipts::Recent}
#[napi]
impl StreamReceipts{
    #[napi(constructor)]
    pub fn new()->Self{Self{rows:Default::default()}}
    #[napi]
    pub fn begin(&mut self,id:String,data:Option<String>)->String{
        use crate::stream_receipts::{valid,entry,FAILED};
        if !valid(&id){return "INVALID_DELIVERY_ID".into()}
        let Some(text)=data else{return self.rows.lookup(&id,None).into()};
        if text.is_empty()||text.encode_utf16().count()>400000{return FAILED.into()}
        match entry(&id,&text){
            Ok(e)=>self.rows.reserve(e).into(),
            Err(code)=>code.into()
        }
    }
    #[napi]
    pub fn finish(&mut self,id:String,ok:bool){self.rows.finish(&id,ok)}
}

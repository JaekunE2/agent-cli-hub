use super::*;
mod parse;
mod redact;
#[napi]
pub struct ScheduleOutput{
    raw:String,
    result:V,
    codex:bool,
    units:usize,
    dropping:bool,
}
#[napi]
impl ScheduleOutput{
    #[napi(constructor)]
    pub fn new(codex:bool)->Self{
        Self{raw:String::new(),codex,units:0,dropping:false,
            result:json!({"completed":false,"failed":false,"sessionId":null,"outputSummary":"","errorSummary":""})}
    }
    #[napi]
    pub fn feed(&mut self,chunk:String){
        for c in chunk.chars(){
            if self.codex&&c=='\n'{
                if self.dropping{parse::fail(&mut self.result,"CLI event exceeded size limit")}
                else if !self.raw.trim().is_empty(){parse::event(&mut self.result,&self.raw)}
                self.raw.clear();
                self.units=0;
                self.dropping=false;
            }else if self.units+c.len_utf16()>131072{
                self.dropping=true;
                if !self.codex{break}
            }else if !self.dropping{
                self.units+=c.len_utf16();
                self.raw.push(c);
            }
        }
    }
    #[napi]
    pub fn finish(&mut self,exit:Option<i32>){
        if self.codex{
            if self.dropping||!self.raw.is_empty(){self.feed("\n".into())}
        }else{parse::cli(&mut self.result,self.raw.trim(),exit==Some(0))}
    }
    #[napi]
    pub fn snapshot(&self)->String{self.result.to_string()}
}

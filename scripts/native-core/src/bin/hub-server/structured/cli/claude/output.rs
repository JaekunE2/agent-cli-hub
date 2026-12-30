use super::*;
#[derive(Default)]
pub struct Reply{sent:bool,boundary:bool,assistant:String}

impl Reply {
    pub fn accept(&mut self,v:&V,job:&runtime::Job,token:&str)->Result<bool>{
        let event=&v["event"];
        let delta=&event["delta"];
        let done=v["type"]=="result";
        if v["type"]=="assistant" && !self.sent{
            // Some clients emit complete text blocks and an empty successful result.
            let content=rows(&v["message"]["content"]);
            let blocks=content.iter().filter(|b|b["type"]=="text")
                .map(|b|text(&b["text"])).filter(|s|!s.trim().is_empty()).collect::<Vec<_>>();
            if !blocks.is_empty(){self.assistant=blocks.join("\n\n")}
            return Ok(false)
        }
        let chunk=if done{
            if v["is_error"]==true || v["subtype"]!="success"{return Err(failure::classify(v,BROKEN))}
            if self.sent{return Ok(true)}
            let result=text(&v["result"]);
            if result.trim().is_empty(){self.assistant.as_str()}else{result}
        }else if v["type"]=="stream_event"{
            if event["type"]=="content_block_stop" && self.sent{self.boundary=true;}
            if event["type"]!="content_block_delta" || delta["type"]!="text_delta"{return Ok(false)}
            text(&delta["text"])
        }else{return Ok(false)};
        if done && chunk.trim().is_empty(){return Err(BROKEN)}
        if !chunk.is_empty(){
            if self.boundary{job.delta("\n\n")?;self.boundary=false}
            self.sent=true;
            job.delta(&crate::redaction::clean(chunk,token))?;
        }
        Ok(done)
    }
}

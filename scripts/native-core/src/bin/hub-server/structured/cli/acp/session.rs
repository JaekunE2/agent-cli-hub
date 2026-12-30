use super::*;

impl Client{
    pub(super) fn plan(&mut self,modes:&V)->Result<bool>{
        let safe=|v:&V|matches!(text(v),"plan"|"read-only"|"readonly");
        if safe(&modes["currentModeId"]){return Ok(true)}
        let Some(mode)=rows(&modes["availableModes"]).iter().find(|m|safe(&m["id"])) else{return Ok(false)};
        let reply=self.request(3,"session/set_mode",json!({"sessionId":self.id,"modeId":mode["id"]}))?;
        Ok(reply["currentModeId"].is_null()||safe(&reply["currentModeId"]))
    }

    pub(super) fn prompt(&mut self,job:&runtime::Job,body:&str,token:&str)->Result<()>{
        self.pipe.send(json!({"id":4,"method":"session/prompt","params":{"sessionId":self.id,
            "prompt":[{"type":"text","text":body}]}})).map_err(|_|BROKEN)?;
        let end=Instant::now()+Duration::from_secs(120);
        let (mut any,mut boundary)=(false,false);
        while Instant::now()<end && !self.stopped(){
            let Some(m)=self.pipe.next().map_err(|_|BROKEN)? else{continue};
            if m["id"]==4{
                if !m["error"].is_null(){return Err(failure::classify(&m["error"],BROKEN))}
                return if any && m["result"]["stopReason"]=="end_turn"{Ok(())}else{Err(BROKEN)}
            }
            let p=&m["params"];
            if m["method"]!="session/update" || p["sessionId"]!=self.id {continue}
            let u=&p["update"];
            let content=&u["content"];
            match text(&u["sessionUpdate"]){
                "current_mode_update" if !matches!(text(&u["currentModeId"]),"plan"|"read-only"|"readonly")=>{
                    let _=self.pipe.send(json!({"method":"session/cancel","params":{"sessionId":self.id}}));
                    return Err(DENIED)
                }
                "agent_message_chunk" if content["type"]=="text" && !text(&content["text"]).is_empty()=>{
                    if boundary{job.delta("\n\n")?;boundary=false}
                    job.delta(&crate::redaction::clean(text(&content["text"]),token))?;
                    any=true;
                }
                "agent_thought_chunk" if !any=>job.phase("thinking")?,
                "tool_call"=>{boundary=any;job.tool("acp","running")?;}
                "tool_call_update"=>match text(&u["status"]){
                    "failed"=>job.tool("acp","failed")?,
                    "completed"=>job.tool("acp","done")?,
                    _=>(),
                },
                _=>(),
            }
        }
        let _=self.pipe.send(json!({"method":"session/cancel","params":{"sessionId":self.id}}));
        Err(if self.stopped(){STOP}else{BROKEN})
    }
}

impl Drop for Client{
    fn drop(&mut self){
        if !self.id.is_empty(){
            let _=self.pipe.send(json!({"id":5,"method":"session/close","params":{"sessionId":self.id}}));
        }
    }
}

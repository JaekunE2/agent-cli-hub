use super::*;
mod messages;

#[derive(Default)]
pub(super) struct Output{
    messages:messages::Messages,
    error:Option<Fail>,
}

impl Output{
    pub fn consume(&mut self,job:&runtime::Job,m:&V,token:&str,turn:&str,ending:bool)->Result<bool>{
        let p=&m["params"];
        let item=&p["item"];
        match text(&m["method"]) {
            "error" if p["willRetry"]!=true=>self.error=Some(failure::classify(&p["error"],BROKEN)),
            "item/agentMessage/delta" if !ending=>self.messages.delta(job,text(&p["delta"]),token)?,
            "item/completed" if !ending && item["type"]=="agentMessage"=>self.messages.complete(job,item,token)?,
            "item/started" if item["type"]=="commandExecution"=>job.tool("commandExecution","running")?,
            "item/completed" if item["type"]=="commandExecution"=>{
                let failed=item["status"]=="failed" || item["exitCode"].as_i64().is_some_and(|n|n!=0);
                job.tool("commandExecution",if failed{"failed"}else{"done"})?;
            }
            "turn/completed" if p["turn"]["id"]==turn=>{
                if ending{return Err(STOP)}
                if p["turn"]["status"]!="completed"{
                    return Err(failure::classify(&p["turn"]["error"],self.error.unwrap_or(BROKEN)))
                }
                self.messages.finish(job,rows(&p["turn"]["items"]),token)?;
                return Ok(true)
            }
            _=>{}
        }
        Ok(false)
    }
}

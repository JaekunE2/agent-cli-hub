use super::*;

#[derive(Default)]
pub(super) struct Messages{
    streamed:String,
    closed:usize,
    ids:std::collections::HashSet<String>,
    emitted:bool,
}

impl Messages{
    pub(super) fn delta(&mut self,job:&runtime::Job,part:&str,token:&str)->Result<()>{
        if part.is_empty(){return Ok(())}
        if self.emitted && self.streamed.is_empty(){job.delta("\n\n")?}
        job.delta(&crate::redaction::clean(part,token))?;
        self.streamed.push_str(part);
        self.emitted=true;
        Ok(())
    }

    pub(super) fn complete(&mut self,job:&runtime::Job,item:&V,token:&str)->Result<()>{
        job.questions(item,token)?;
        let body=text(&item["text"]);
        if body.trim().is_empty()&&self.streamed.is_empty(){return Ok(())}
        let id=text(&item["id"]);
        if !id.is_empty()&&!self.ids.insert(id.to_owned()){return Ok(())}
        // A completed message can arrive with no deltas or with just a streamed prefix.
        if let Some(tail)=body.strip_prefix(&self.streamed).filter(|s|!s.trim().is_empty()){
            self.delta(job,tail,token)?;
        }
        self.streamed.clear();
        self.closed+=1;
        Ok(())
    }

    pub(super) fn finish(&mut self,job:&runtime::Job,items:&[V],token:&str)->Result<()>{
        let closed=self.closed;
        for (i,item) in items.iter().filter(|v|v["type"]=="agentMessage").enumerate(){
            if i<closed&&text(&item["id"]).is_empty(){job.questions(item,token)?}
            else{self.complete(job,item,token)?}
        }
        if !self.emitted{return Err(BROKEN)}
        Ok(())
    }
}

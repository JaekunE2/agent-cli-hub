use super::*;
mod command;
impl Turn{
    pub(super) fn codex(&mut self,e:&V,line:Line,assistant:bool)->bool{
        let p=&e["payload"];
        if p["turn_id"].is_string()&&p["turn_id"]!=self.id{return false}
        if e["type"]=="event_msg"{
            if matches!(text(&p["type"]),"task_complete"|"turn_complete")&&p["turn_id"]==self.id{return true}
            if p["type"]=="turn_aborted"||p["type"]=="error"&&p["will_retry"]!=true{
                self.answer=None;self.files.clear();self.calls.clear();self.checks.clear();return false
            }
        }
        if assistant&&p["type"]=="message"&&p["role"]=="assistant"&&p["phase"]!="commentary"{
            if !self.final_seen||p["phase"]=="final_answer"{self.answer=Some(line.at)}
            self.final_seen|=p["phase"]=="final_answer";
        }
        if line.raw.len()>MAX{return false}
        self.command(e);
        if e["type"]!="event_msg"{return false}
        if p["type"]=="item_completed"{
            let item=&p["item"];
            if let Some((file,diff))=patch::gem(item){
                self.add(file,line.span(text(&item["id"]),true),Some(patch::stats(&diff)));
            }
        }
        if let Some(c)=patch::codex(e){
            let Some(id)=c["call_id"].as_str().or_else(||c["id"].as_str()).filter(|s|valid(s))else{return false};
            if let Some(changes)=c["changes"].as_object(){
                let mut span=line.span(id,false);
                for path in changes.keys().take(21){
                    let diff=patch::read(e,"codex",path,id,1);
                    span.diff=diff.is_some();
                    self.add(path,span.clone(),diff.as_deref().map(patch::stats))
                }
            }
        }
        false
    }
}

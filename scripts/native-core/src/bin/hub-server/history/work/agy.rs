use super::*;
mod tools;
fn task(raw:&str)->Option<&str>{
    static TASK:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r#"(?i)\bTask ID\s*:?\s*["'\x60\[]?([a-f\d-]{36}(?:/task-\d+)?)(?:[^\w/-]|$)"#).unwrap());
    TASK.captures(raw.get(..1500).unwrap_or(raw))?.get(1).map(|v|v.as_str())
}
impl Turn{
    pub(super) fn agy(&mut self,e:&V,line:Line,assistant:bool)->bool{
        if assistant{self.answer=Some(line.at)}
        if line.raw.len()>MAX{return false}
        let out=text(&e["content"]);
        let check=|s:&mut Self,c|if let Some(n)=out.lines().find_map(|l|l.strip_prefix("Command exited with code ")?
            .split_once('.')?.0.parse::<u64>().ok()){
            s.check(c,n!=0,&e["content"],&e["created_at"]);
        };
        if e["type"]=="SYSTEM_MESSAGE"&&e["source"]=="SYSTEM"{
            if let Some(Action::Check(c))=task(out).and_then(|id|self.take(id)){check(self,c)}
            return false
        }
        if e["source"]!="MODEL"{return false}
        let Some(step)=e["step_index"].as_u64()else{return false};
        if e["type"]=="PLANNER_RESPONSE"{self.planner(e,line,step);return false}
        if e["type"]!="GENERIC"{return false}
        let key=step.to_string();
        if e["status"]=="RUNNING"{
            if let Some(id)=task(out){
                if let Some(Action::Check(mut c))=self.take(&key){
                    c.begin(&e["created_at"]);
                    self.remember(id,Action::Check(c))
                }
            }
        }else if e["status"]=="DONE"{
            match self.take(&key){
                Some(Action::Finish)=>return true,
                Some(Action::Check(c))=>check(self,c),
                Some(Action::Agy(path,mut span,stats))=>{
                    if let Some(start)=tools::start(out){
                        span.start=start;
                        self.add(&path,span,stats);
                    }else if out.lines().any(|l|l.starts_with("Overwrote file.")){
                        span.diff=false;
                        self.add(&path,span,None)
                    }
                }
                _=>()
            }
        }
        false
    }
}

use super::*;
impl Goal{
    pub(in crate::history) fn context(&mut self,turn:&V,info:&V){
        let Some(limit)=info["model_context_window"].as_u64().filter(|n|*n>0)else{return};
        let Some(used)=info["last_token_usage"]["total_tokens"].as_u64()else{return};
        if self.turn.is_empty()||turn.as_str().is_some_and(|id|id!=self.turn){return}
        let row=if self.tagged.row["status"]=="running"&&self.tagged.turn==self.turn{&mut self.tagged.row}
            else if self.round==self.turn&&self.row["status"]=="running"{&mut self.row}
            else{return};
        let n=((used as f64/limit as f64)*100.0).round().min(100.0) as u64;
        if row["activity"]["contextPct"]!=n{
            row["activity"]["contextPct"]=json!(n);
            self.revision+=1
        }
    }
    pub(in crate::history) fn activity(&mut self,turn:&str,mut activity:V,unresolved:bool){
        if !turn.is_empty()&&self.turn!=turn{return}
        let t=&mut self.tagged;
        let row=if t.row["status"]=="running"&&t.turn==turn{
            if t.steered{return}
            t.failed_checks=unresolved;
            &mut t.row
        }else if !turn.is_empty()&&self.row["status"]=="running"&&self.round==turn{&mut self.row}
        else{return};
        if let Some(n)=row["activity"]["contextPct"].as_u64(){activity["contextPct"]=json!(n)}
        if row["activity"]!=activity{
            row["activity"]=activity;
            self.revision+=1
        }
    }
}

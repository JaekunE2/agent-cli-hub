use super::*;
impl Goal{
    pub(in crate::history) fn add_usage(&mut self,agent:&str,turn:&V,tokens:u64,usd:Option<f64>){
        if agent=="codex"&&(self.turn.is_empty()||turn.as_str().is_some_and(|v|v!=self.turn)){return}
        let t=&mut self.tagged;
        let row=if t.row["agent"]==agent&&t.row["status"]=="running"&&self.turn==t.turn{
            if t.steered{return}
            &mut t.row
        }else if agent=="codex"&&self.round==self.turn&&self.row["status"]=="running"{&mut self.row}
        else{return};
        let u=&mut row["usage"];
        let old=u["tokens"].as_u64().unwrap_or(0);
        let price=if old==0{usd}else{usd.zip(u["usd"].as_f64()).map(|(a,b)|a+b)};
        *u=json!({"tokens":old.saturating_add(tokens),"usd":price});
        self.revision+=1;
    }
}

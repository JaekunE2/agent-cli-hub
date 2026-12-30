use super::*;

fn totals(value:&V,include:bool)->Option<[u64;5]>{
    let mut parts=["input_tokens","cached_input_tokens","cache_write_input_tokens",
        "output_tokens","reasoning_output_tokens"].map(|k|value[k].as_u64().unwrap_or(0));
    if parts.iter().any(|v|*v>MAX){return None}
    if !include||value["total_tokens"].as_u64()==Some(parts[0]+parts[3]+parts[4]){
        parts[3]+=parts[4]
    }
    Some(parts)
}
impl Cursor{
    pub(crate) fn tally(&mut self,at:&str,turn:&V,info:&V,limits:&V){
        if !self.enabled||!turn.is_null()&&turn!=&self.turn{return}
        let used=self.rates(limits);
        let total=&info["total_token_usage"];
        if !total.is_object(){return}
        let include=info["last_usage_includes_reasoning"]!=false;
        let Some((current,tokens))=self.count(total,&info["last_token_usage"],include)else{return};
        let Some(at)=stamp(at)else{return};
        if self.turn.is_empty()||self.pending.len()>=8192{return}
        let key=json!([at,self.turn,current[0],current[1],current[2],current[3],current[4]]).to_string();
        let end=if within(self.end,at){self.end}else{0};
        self.pending.push((key,Event{at,end,used:used.filter(|_|end>0),tokens,plan:self.plan.clone(),
            model:self.model.clone(),effort:self.effort.clone()}))
    }
    fn count(&mut self,total:&V,last:&V,include:bool)->Option<([u64;5],[u64;5])>{
        let current=totals(total,include)?;
        let delta=match self.previous.replace(current){
            Some(prev)if (0..5).all(|i|current[i]>=prev[i])=>
                std::array::from_fn(|i|current[i]-prev[i]),
            _ if last.is_object()=>totals(last,include)?,
            _=>current,
        };
        (delta.iter().any(|v|*v!=0)&&delta[1]<=delta[0]&&delta[4]<=delta[3]).then_some((current,delta))
    }
}

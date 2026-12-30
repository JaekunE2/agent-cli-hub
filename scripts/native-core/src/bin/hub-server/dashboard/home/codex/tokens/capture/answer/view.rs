use super::*;
impl Turn{
    pub(crate) fn decorate(&self,row:&mut V){
        row["codexTurnId"]=self.key.clone().into();
        if self.groups.is_empty(){return}
        // A transcript alone cannot certify account ownership. Never attach an address here.
        let label=|s:&String|if s.is_empty(){V::Null}else{V::String(s.clone())};
        row["codexUsage"]=V::Array(self.groups.iter().map(|g|{
            let [input,cache,write,output,reason,events]=g.counts;
            json!({"account":null,"model":label(&g.model),"effort":label(&g.effort),
                "events":events,"input_tokens":input,"cached_input_tokens":cache,
                "cache_write_input_tokens":write,"output_tokens":output,
                "reasoning_output_tokens":reason,"total_tokens":input+output,
                "uncached_input_tokens":input-cache})
        }).collect());
    }
}

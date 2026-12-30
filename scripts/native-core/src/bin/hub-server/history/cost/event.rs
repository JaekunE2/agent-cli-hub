use super::*;
use serde::Deserialize;
fn key(values:[&V;3])->Option<String>{
    values.iter().find_map(|v|{
        if let Some(s)=v.as_str().filter(|s|!s.is_empty()){return Some(s.to_owned())}
        v.as_u64().map(|n|n.to_string())
    })
}
#[derive(Deserialize)]
struct Event{r#type:String,#[serde(default)]timestamp:String,payload:Payload}
#[derive(Deserialize)]
struct Payload{#[serde(default)]turn_id:V,r#type:String,info:V,#[serde(default)]rate_limits:V}
impl Counters{
    // Skip unrelated output. Only usage counters and the weekly window reach the ledger.
    pub(in crate::history) fn line(&mut self,line:&[u8],goal:&mut super::super::goal::Goal){
        let before=self.value;
        let Ok(e)=serde_json::from_slice::<Event>(line)else{return};
        let info=e.payload.info;
        if e.r#type=="event_msg"&&e.payload.r#type=="token_count"{
            goal.context(&e.payload.turn_id,&info);
            if !info["total_token_usage"].is_object(){return}
            self.weekly.tally(&e.timestamp,&e.payload.turn_id,&info,&e.payload.rate_limits);
            self.codex(&info["total_token_usage"],info.get("last_token_usage"),
                info["last_usage_includes_reasoning"]!=false,day_key(&e.timestamp));
            self.record(before,"codex",&e.payload.turn_id,goal)
        }
    }
    pub(in crate::history) fn observe(&mut self,agent:&str,e:&V,goal:&mut super::super::goal::Goal){
        let before=self.value;
        if agent=="codex"{self.weekly.observe(e)}
        match agent{
            "codex" if e["type"]=="event_msg"&&e["payload"]["type"]=="token_count"=>{
                let info=&e["payload"]["info"];
                goal.context(&e["payload"]["turn_id"],info);
                let u=&info["total_token_usage"];
                if u.is_object(){
                    self.codex(u,info.get("last_token_usage"),
                        info["last_usage_includes_reasoning"]!=false,
                        e["timestamp"].as_str().and_then(day_key))
                }
            }
            "claude" if e["type"]=="assistant"&&e["message"]["usage"].is_object()&&e["isSidechain"]!=true=>{
                let u=&e["message"]["usage"];
                self.increment(key([&e["message"]["id"],&e["uuid"],&e["timestamp"]]),
                    ["input_tokens","output_tokens","cache_read_input_tokens","cache_creation_input_tokens"].map(|k|n(&u[k])),
                    e["timestamp"].as_str().and_then(day_key))
            }
            "agy" if e["type"]=="PLANNER_RESPONSE"=>{
                let fields=["input_tokens","output_tokens","cache_read_tokens","cache_write_tokens"];
                if fields.iter().any(|k|e[*k].is_u64()){
                    self.increment(key([&e["step_index"],&e["created_at"],&V::Null]),fields.map(|k|n(&e[k])),
                        e["created_at"].as_str().and_then(day_key))
                }
            }
            _=>{}
        }
        self.record(before,agent,&e["payload"]["turn_id"],goal);
    }
}

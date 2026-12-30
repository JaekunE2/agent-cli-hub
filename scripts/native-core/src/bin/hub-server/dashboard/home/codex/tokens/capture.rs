use super::*;
mod counters;
mod answer;
pub(crate) use answer::Turn;
mod rates;
mod scan;
pub(crate) mod watch;
#[derive(Default,Clone,serde::Serialize,serde::Deserialize)]
pub(crate) struct Cursor{
    #[serde(skip)] answer:answer::Marker,
    enabled:bool,turn:String,model:String,effort:String,
    plan:String,end:i64,previous:Option<[u64;5]>,#[serde(skip)] pending:Vec<(String,Event)>
}
fn label(v:&V)->String{v.as_str().filter(|s|valid(s)).unwrap_or("").to_owned()}

impl Cursor{
    pub(crate) fn current_model(&self)->&str{&self.model}
    pub(crate) fn observe(&mut self,e:&V){
        let p=&e["payload"];
        let kind=text(&e["type"]);
        if kind=="session_meta"{
            *self=Self{enabled:matches!(text(&p["source"]),"cli"|"exec"),..Default::default()};
            return
        }
        if kind=="response_item"{self.answer.observe(p,&self.turn);return}
        let name=if kind=="event_msg"{text(&p["type"])}else{""};
        if kind=="turn_context"||name=="task_started"{
            let turn=label(&p["turn_id"]);
            if !turn.is_empty()&&turn!=self.turn{
                self.answer=Default::default();
                self.turn=turn;
                self.end=0;
                self.plan.clear();
                self.pending.clear();
            }
            if kind=="turn_context"{
                self.model=label(&p["model"]);
                self.effort=label(p.get("effort").unwrap_or(&p["reasoning_effort"]));
            }
            return
        }
        match name{
            "model_reroute"=>if valid(text(&p["to_model"])){self.model=label(&p["to_model"])},
            "token_count"=>self.tally(text(&e["timestamp"]),&p["turn_id"],&p["info"],&p["rate_limits"]),
            "task_complete"|"turn_aborted" if !self.turn.is_empty()&&p["turn_id"]==self.turn=>{
                if name=="task_complete"{self.answer.finish(&self.turn,&self.pending)}
                if !self.pending.is_empty(){native::enqueue(std::mem::take(&mut self.pending))}
                self.turn.clear();
            },
            _=>{}
        }
    }

}

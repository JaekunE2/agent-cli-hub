use super::*;

#[derive(Default,Clone)]
pub(super) struct Marker{
    pub position:Option<(usize,bool)>,candidate:Option<bool>,
    pub ready:Option<(usize,Turn)>
}
#[derive(Clone)]
pub(crate) struct Turn{key:String,groups:Vec<Breakdown>}
#[derive(Clone)]
struct Breakdown{model:String,effort:String,counts:[u64;6]}
impl Marker{
    pub fn observe(&mut self,row:&V,id:&str){
        self.candidate=if !id.is_empty()&&row["type"]=="message"&&row["role"]=="assistant"&&
            (row["turn_id"].is_null()||row["turn_id"]==id){
            match text(&row["phase"]){
                "final_answer"=>Some(true),
                "" if !self.position.is_some_and(|(_,finalized)|finalized)=>Some(false),
                _=>None
            }
        }else{None}
    }
    pub fn finish(&mut self,id:&str,events:&[(String,Event)]){
        let Some((pos,_))=self.position.take()else{return};
        let mut grouped=Map::new();
        let mut seen=Set::new();
        for (key,e) in events{
            if !seen.insert(key){continue}
            let sums=grouped.entry((&e.model,&e.effort)).or_insert([0u64;6]);
            for (a,b) in sums.iter_mut().zip(e.tokens){*a=a.saturating_add(b).min(MAX)}
            sums[5]+=1;
        }
        let mut groups:Vec<_>=grouped.into_iter().map(|((model,effort),counts)|Breakdown{
            model:model.clone(),effort:effort.clone(),counts
        }).collect();
        groups.sort_by_key(|g|std::cmp::Reverse(g.counts[0]+g.counts[3]));
        self.ready=Some((pos,Turn{key:id.into(),groups}));
    }
}
impl Cursor{
    pub(crate) fn answer(&mut self,index:Option<usize>)->Option<(usize,Turn)>{
        if let (Some(pos),Some(finalized))=(index,self.answer.candidate.take()){
            self.answer.position=Some((pos,finalized))
        }
        self.answer.ready.take()
    }
}
mod view;

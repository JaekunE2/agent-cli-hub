use super::*;
#[derive(Default)]
pub(super) struct Windows{
    owners:Map<i64,Set<(String,String)>>,
    pub latest:Map<String,i64>,
    pub observed:Map<String,Event>
}
impl Windows{
    pub fn new(saved:&V,usage:&V,needle:&str,now:i64)->Self{
        let mut w=Self::default();
        let mut add=|end:i64,owner:&str,plan:&str|{
            if valid(owner)&&(plan.is_empty()||valid(plan)){
                w.owners.entry(end).or_default().insert((owner.to_owned(),plan.to_owned()));
                if within(end,now)&&selected(needle,owner){
                    let v=w.latest.entry(owner.to_owned()).or_default();
                    *v=(*v).max(end)
                }
            }
        };
        if let Some(map)=saved.as_object(){
            for (k,r) in map{
                let Ok(end)=k.parse()else{continue};
                for a in rows(r){add(end,&text(&a["account"]).to_lowercase(),&text(&a["plan"]).to_lowercase());}
            }
        }
        for a in rows(&usage["accounts"]).iter().filter(|a|a["ok"]==true){
            let owner=a["email"].as_str().filter(|s|!s.is_empty()).unwrap_or(text(&a["id"])).to_lowercase();
            let plan=text(&a["plan"]).to_lowercase();
            for m in rows(&a["meters"]){
                let name=text(&m["name"]).to_lowercase();
                if !name.starts_with("codex ")||!name.contains("주간")&&!name.contains("weekly"){continue}
                let Some(end)=stamp(text(&m["resetsAt"])).map(|n|n/1000)else{continue};
                add(end,&owner,&plan);
                let Some(at)=stamp(text(&a["fetchedAt"]))else{continue};
                if !within(end,at)||!within(end,now)||at>now||!valid(&owner)||!selected(needle,&owner){continue}
                if let Some(used)=pct(&m["usedPercent"]){
                    w.observed.insert(owner.clone(),Event{at,end,plan:plan.clone(),model:String::new(),
                        effort:String::new(),tokens:[0;5],used:Some(used)});
                }
            }
        }
        w
    }
    pub fn resolve(&self,e:&Event)->String{
        let mut owners=Set::new();
        for n in [e.end,e.end-1,e.end+1]{
            for (owner,p) in self.owners.get(&n).into_iter().flatten(){
                if p==&e.plan||n==e.end&&(p.is_empty()||e.plan.is_empty()){owners.insert(owner);}
            }
            if n==e.end&&(!owners.is_empty()||e.plan.is_empty()||e.end==0){break}
        }
        if owners.len()==1{owners.into_iter().next().unwrap().clone()}else{String::new()}
    }
}

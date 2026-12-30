use super::*;
pub(super) struct Graph<'a>{
    tasks:HashMap<&'a str,&'a V>,
    children:HashMap<&'a str,Vec<&'a V>>,
}
impl<'a> Graph<'a>{
    pub(super) fn new(p:&'a V)->Self{
        let mut out=Self{tasks:HashMap::new(),children:HashMap::new()};
        for t in rows(&p["tasks"]){
            out.tasks.insert(text(&t["id"]),t);
            let parent=text(&t["parentId"]);
            if !parent.is_empty()&&t["autoExclude"]!=true&&(p["autopilot"]==true||!text(&t["leaderTurnId"]).is_empty()){
                out.children.entry(parent).or_default().push(t);
            }
        }
        out
    }
    pub(super) fn children(&self,t:&V)->&[&'a V]{
        self.children.get(text(&t["id"])).map_or(&[],Vec::as_slice)
    }
    fn parents(&self,t:&V)->Option<Vec<&'a V>>{
        let mut out=vec![];
        let mut key=text(&t["parentId"]);
        while !key.is_empty(){
            let &parent=self.tasks.get(key)?;
            if out.len()>=self.tasks.len()||parent["id"]==t["id"]{return None}
            out.push(parent);
            key=text(&parent["parentId"]);
        }
        Some(out)
    }
    pub(super) fn ready(&self,t:&V,auto:bool)->bool{
        if t["stage"]=="planned"&&self.children(t).iter().any(|q|q["stage"]!="done"){return false}
        let Some(parents)=self.parents(t)else{return false};
        if auto&&parents.iter().any(|r|r["stage"]=="done"||r["autoExclude"]==true||
            r["reviewPaused"]==true||r["launchBlock"].is_object()){return false}
        for task in std::iter::once(t).chain(parents){
            for id in ["after","prerequisites"].iter().flat_map(|k|rows(&task[*k])){
                let Some(&dep)=self.tasks.get(text(id))else{return false};
                if dep["stage"]=="done"{continue}
                if task["id"]!=t["id"]&&self.parents(dep).is_some_and(|p|p.iter().any(|r|r["id"]==task["id"])){continue}
                return false
            }
        }
        true
    }
}
pub(in crate::projects::edit::run) fn ready(p:&V,t:&V)->bool{Graph::new(p).ready(t,false)}

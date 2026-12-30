use super::*;
impl Player{
    pub fn styled(&self)->bool{!self.draft.rules.is_empty()}
    pub fn reset_draft(&mut self){self.draft=Draft::default();self.selected.clear()}
    pub async fn pick(&mut self,s:String)->Result<()>{
        self.entry_frame().await?;
        if let Some(i)=self.selected.iter().position(|k|k==&s){self.selected.remove(i);}
        else{
            if self.selected.len()>=30{return Err(BAD)}
            if self.selected.is_empty()&&!self.styled(){self.draft.files=self.sources().await?;}
            self.selected.push(s)
        }
        Ok(())
    }
    pub async fn parent(&mut self,s:&str)->Result<()>{
        self.entry_frame().await?;
        let i=self.selected.iter().position(|k|k==s).ok_or(BAD)?;
        let p=self.browser.parent_selector(s).await.map_err(|_|BAD)?;
        self.selected.remove(i);
        if !self.selected.contains(&p){self.selected.push(p)}
        Ok(())
    }
    pub(in super::super) async fn describe(&mut self,v:&mut V)->Result<()>{
        let mut elements=vec![];
        for s in &self.selected{
            let b=&mut self.browser;
            let Ok(node)=b.find(s).await else{elements.push(V::Null);continue};
            let id=node.id;
            let Ok(m)=b.tab("DOM.getBoxModel",json!({"backendNodeId":id})).await else{elements.push(V::Null);continue};
            let desc=b.tab("DOM.describeNode",json!({"backendNodeId":id})).await.map_err(|_|IO)?;
            let tag=text(&desc["node"]["localName"]);
            elements.push(json!({"label":if s.starts_with('['){format!("{tag}{s}")}else{s.clone()},
                "parent":!matches!(tag,"body"|"html"|"head"),"width":m["model"]["width"],"height":m["model"]["height"]}))
        }
        v["elements"]=V::Array(elements);
        v["changes"]=json!(self.draft.rules.values().collect::<Vec<_>>());
        v["sheets"]=json!(self.draft.files.keys().filter(|s|s.ends_with(".css")).collect::<Vec<_>>());
        v["pending"]=json!(self.draft.rules.len());
        Ok(())
    }
}

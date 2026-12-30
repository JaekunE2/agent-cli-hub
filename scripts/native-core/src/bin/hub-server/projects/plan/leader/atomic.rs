use super::*;
pub(in crate::projects::plan) struct Project{pub p:V,pub link:V,pub original:V,pub result:Option<V>}
impl Project{
    pub fn read(id:&str)->Result<Self>{
        let (_,data)=edit::transaction::open().map_err(|_|stale())?;
        let p=rows(&data["projects"]).iter().find(|p|p["id"]==id).ok_or_else(stale)?.clone();
        let mut link=data["links"][id].clone();
        if link.is_null(){link=json!({"ids":[]})}
        if !link.is_object()||link.get("leaderTurns").is_some_and(|a|!a.is_array()){return Err(stale())}
        let original=p.clone();
        Ok(Self{p,link,original,result:None})
    }
    pub fn save(&mut self,h:&Hub,turn:Option<&V>,failure:bool)->Result<()>{
        let id=text(&self.p["id"]);
        let _lock=crate::sessions::WRITE.write().map_err(|_|stale())?;
        let (f,mut data)=edit::transaction::open().map_err(|_|stale())?;
        let i=rows(&data["projects"]).iter().position(|p|p["id"]==id).ok_or_else(stale)?;
        if !failure&&data["projects"][i]!=self.original{return Err(stale())}
        let link=&mut data["links"][id];
        if link.is_null(){*link=json!({"ids":[]})}
        if !link.is_object()||link["leaderTurns"]!=self.link["leaderTurns"]{return Err(stale())}
        if let Some(t)=turn{
            if link["leaderSettings"]!=self.link["leaderSettings"]{return Err(stale())}
            if link["leaderTurns"].is_null(){link["leaderTurns"]=json!([])}
            let list=link["leaderTurns"].as_array_mut().ok_or_else(stale)?;
            if let Some(old)=list.iter_mut().find(|v|v["id"]==t["id"]){*old=t.clone()}else{list.push(t.clone())}
        }else if self.p==self.original{link["leaderSettings"]=self.link["leaderSettings"].clone()}
        if let Some(v)=&self.result{
            let n=text(&v["number"]);
            if link["versionResults"].is_null(){link["versionResults"]=json!({})}
            if !link["versionResults"].is_object()||!link["versionResults"][n].is_null(){return Err(stale())}
            link["versionResults"][n]=v.clone();
        }
        let changed=link.clone();
        if !failure&&self.p!=self.original{
            data["projects"][i]=self.p.clone();
            store::decode(&data).ok_or_else(bad)?;
        }
        f.save(&data).map_err(|_|stale())?;
        self.link=changed;
        store::invalidate();
        crate::events::publish(&h.bus,"projects",&json!({"projectId":id}));
        Ok(())
    }
}

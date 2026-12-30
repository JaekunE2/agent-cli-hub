use super::*;
pub(super) mod chat;
#[derive(Clone)]
pub(super) struct Scope{
    pub project:String,pub task:String,pub cwd:String,pub card:V,pub chat:V,pub query:Params,
}
impl Scope{
    pub async fn load(h:&Hub,q:Params,apply:bool)->Checked<Self>{
        if q.contains_key("sid")||q.contains_key("term"){return chat::lookup(h,q,apply).await}
        spawn_blocking(move||Self::project(q,apply)).await.map_err(|_|unavailable())?
    }
    pub(super) fn project(q:Params,apply:bool)->Checked<Self>{
            let p=existing(q.get("project").ok_or_else(missing)?).ok_or_else(missing)?;
            let tid=q.get("task").ok_or_else(missing)?;
            let t=rows(&p["tasks"]).iter().find(|t|t["id"]==tid.as_str()).ok_or_else(missing)?;
            if apply&&(matches!(s(&t["stage"]),"doing"|"review"|"merge")||t["nativeLaunch"].is_object()||
                ["pausedAt","archivedAt"].iter().any(|k|p[*k].as_u64().unwrap_or(0)>0)){return Err(stale())}
            let cwd=edit::run::chat_folder(&p,t).ok_or_else(bad)?;
            Self::new(s(&p["id"]).into(),t.clone(),cwd,V::Null,q)
    }
    fn new(project:String,card:V,path:PathBuf,chat:V,query:Params)->Checked<Self>{
        let task=s(&card["id"]).to_owned();
        if path.parent().is_none()||!files::directory(&path).unwrap_or(false)||[&project,&task].into_iter().any(|v|
            v.is_empty()||v.len()>180||v.chars().any(char::is_control)){return Err(bad())}
        let cwd=path.to_str().ok_or_else(bad)?.to_owned();
        Ok(Self{project,task,cwd,card,chat,query})
    }
    pub fn version(&self)->&str{s(&self.card["version"])}
    pub fn matches(&self,run:&V)->bool{
        run["project"]==self.project&&run["task"]==self.task&&run["version"]==self.version()&&
            files::absolute(s(&run["cwd"])).ok().as_deref()==Some(Path::new(&self.cwd))&&
            (run["scope"].is_null()||run["scope"]==self.basis())
    }
    pub fn basis(&self)->String{
        let mut fields=pick(&self.card,"id title detail version worktreePath");
        for key in ["writePaths","checks","role","apiExecution"]{fields[key]=self.card[key].clone()}
        digest(json!([self.project,self.cwd,fields,self.chat]).to_string().as_bytes())
    }
}

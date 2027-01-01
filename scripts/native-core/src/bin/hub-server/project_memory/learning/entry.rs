use super::*;

#[derive(Serialize,Deserialize)]
pub(super) struct Entry{
    pub id:String,pub agent:String,pub status:String,pub recipe:Recipe,pub created:i64,
    pub sid:String,profile:String,preview:bool,
    pub reason:Option<String>,
}

pub(super) fn source(s:&Store,sid:&str,agent:&str)->Option<turns::Source>{
    if history::policy::read()?.owners.contains_key(sid){return None}
    let term=json!({"agent":agent,"sessionId":sid,"cwd":s.cwd});
    recall::binding::source(sid,&term).map(|p|p.0)
}
fn fingerprint(profile:&Path)->String{digest(profile.to_string_lossy().as_bytes())}

impl Entry{
    pub fn new(s:&Store,sid:&str,agent:&str,recipe:Recipe)->Option<Self>{
        let src=source(s,sid,agent)?;
        let profile=fingerprint(&src.root);
        let preview=recipe.ops.first().is_some_and(|v|v=="fill"||v=="click");
        let mut row=Self{id:String::new(),agent:agent.into(),sid:sid.into(),recipe,preview,profile,
            status:"draft".into(),reason:None,created:crate::usage::millis()};
        row.id=row.slug(&digest(s.key.as_bytes()))?;
        Some(row)
    }
    fn slug(&self,project:&str)->Option<String>{
        self.recipe.title()?;
        let key=json!([project,self.agent,self.profile,self.recipe,self.preview]);
        Some(format!("hub-learn-{}-{}",&self.recipe.topic,&digest(key.to_string().as_bytes())[..16]))
    }
    pub fn content(&self,project:&str)->Option<String>{
        if self.slug(project)?!=self.id{return None}
        self.recipe.render(&self.id,self.preview)
    }
    pub fn ready(&self,project:&str,profile:Option<&Path>)->bool{
        let Some(body)=self.content(project)else{return false};
        let dir=if self.agent=="agy"{None}else{profile};
        snippets::learned_active(&self.agent,dir,&self.id,&body,project)
    }
    pub fn profile(&self,s:&Store)->Option<PathBuf>{
        let src=source(s,&self.sid,&self.agent)?;
        (self.profile==fingerprint(&src.root)).then_some(src.root)
    }
    pub fn view(&self,s:&Store,project:&str)->V{
        let valid=self.status!="active"||self.profile(s).is_some_and(|p|self.ready(project,Some(&p)));
        json!({"id":self.id,"title":self.recipe.title(),"agent":self.agent,
            "source":if self.preview{"browser"}else{"session"},"steps":self.recipe.ops.len(),"createdAt":self.created,
            "status":if valid{self.status.as_str()}else{"disabled"},"reason":self.reason})
    }
}

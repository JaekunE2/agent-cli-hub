use super::*;
pub(in crate::project_memory) struct Scope<'a>{
    pub s:&'a Store,pub rules:history::policy::Policy,pub archived:HashSet<String>,
    pub links:links::Links,pub sid:&'a str,pub group:&'a str,pub dir:Option<PathBuf>
}
impl<'a> Scope<'a>{
    pub(in crate::project_memory) fn new(s:&'a Store,b:&'a V)->Result<Self,String>{
        let (sid,group)=(text(&b["sessionId"]),text(&b["group"]));
        if ["sessionId","group"].iter().any(|k|!b[*k].is_null()&&!b[*k].is_string())
            ||(!sid.is_empty()&&!auto::valid(sid))||group.len()>120{return Err(INVALID.into())}
        Ok(Self{s,sid,group,links:links::load()?,dir:s.dir(false)?,
            rules:history::policy::read().ok_or(BAD)?,archived:history::policy::archived().ok_or(BAD)?})
    }
    pub fn matches(&self,cwd:&str)->bool{
        store::session_path(cwd).is_some_and(|p|store::folder(&p)==self.s.key)
    }
    pub fn includes(&self,id:&str,g:&str)->bool{
        (self.sid.is_empty()||self.sid==id)&&(self.group.is_empty()||self.group==g)
            &&!self.archived.contains(id)&&!self.rules.hidden.contains(id)
    }
    pub fn permits(&self,id:&str)->bool{
        if !self.includes(id,self.links.group(id,"").0){return false}
        if let Some(dir)=&self.dir{
            let flag=dir.join(format!(".session-{}",hash(id)));
            return files::read(&flag,16).is_ok_and(|v|v.is_none_or(|b|b==b"on"));
        }
        true
    }
    pub fn current(&self,id:&str)->bool{
        if !self.permits(id){return false}
        if crate::structured::valid_id(id){return crate::structured::directory(id).is_some_and(|cwd|self.matches(text(&cwd)))}
        history::catalog::current(id).and_then(|src|history::catalog::preview(&src))
            .is_some_and(|v|!v.auto&&self.matches(&v.cwd))
    }
}

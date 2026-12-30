use super::*;
use std::path::PathBuf;
fn key(s:&str)->PathBuf{
    if cfg!(windows){PathBuf::from(s.to_lowercase())}else{PathBuf::from(s)}
}
pub(super) struct Use{
    active:Vec<PathBuf>,
    projects:Vec<PathBuf>,
    unknown:bool,
}
impl Use{
    pub(super) fn from(terms:&[V])->Self{
        let mut active=vec![];
        for t in terms.iter().filter(|t|t["exited"].is_null()){
            active.push(key(text(&t["cwd"])));
            if let Some(p)=target::current(t).1{active.push(key(&p))}
        }
        let mut projects=vec![];
        let Some(all)=crate::projects::snapshot()else{return Self{active,projects,unknown:true}};
        for p in all.iter(){
            projects.push(key(text(&p["cwd"])));
            for v in p["versions"].as_array().into_iter().flatten(){
                projects.push(key(text(&v["workspace"])))
            }
            for t in p["tasks"].as_array().into_iter().flatten(){
                for k in ["worktreePath","integrationWorktreePath","worktree","integrationWorktree"]{
                    if let Some(dir)=t[k].as_str().filter(|s|!s.is_empty()){projects.push(key(dir));}
                }
            }
        }
        Self{active,projects,unknown:false}
    }
    pub(super) fn check(&self,v:&mut V){
        let path=key(text(&v["path"]));
        v["hasActiveTerm"]=json!(self.active.iter().any(|s|s.starts_with(&path)));
        v["inProjects"]=json!(self.unknown||self.projects.iter().any(|s|s.starts_with(&path)||
            !s.is_absolute()&&s.file_name().is_some()&&s.file_name()==path.file_name()));
    }
}

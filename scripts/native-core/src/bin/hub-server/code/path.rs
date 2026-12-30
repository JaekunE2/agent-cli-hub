use super::*;
mod guard;
pub(super) fn safe_root(p:&Path)->bool{guard::remote(p).is_ok()}
pub(super) fn visible(p:&Path)->Result<()>{guard::check_target(p)}
pub(super) fn root(q:&V,remote:bool,terms:&[V])->Result<Root>{
    let mut raw=text(&q["cwd"]).trim().to_owned();
    let mut label=String::new();
    if raw.is_empty()&&q["id"].is_string()&&q["action"].is_null(){
        let (cwd,alias)=crate::git_review::code_root(&json!({"id":q["id"]}),terms).ok_or_else(denied)?;
        raw=if remote{alias}else{cwd};
    }
    if remote{
        if !raw.starts_with("hub-git/"){return Err(denied())}
        (raw,label)=crate::git_review::code_root(&json!({"cwd":raw}),terms).ok_or_else(denied)?;
    }else if raw.is_empty(){
        let p=files::absolute(text(&q["path"])).map_err(|_|bad())?;
        raw=p.parent().and_then(Path::to_str).ok_or_else(bad)?.to_owned();
    }
    let dir=files::absolute(&raw).map_err(|_|denied())?;
    if !files::directory(&dir).map_err(|_|denied())?{return Err(missing())}
    if remote{guard::remote(&dir)?}else{label=dir.to_string_lossy().into_owned()}
    Ok(Root{dir,label,remote})
}
impl Root{
    pub(super) fn name(&self,f:&File)->String{
        if self.remote{format!("{}/{}",self.label,f.rel)}else{f.full.to_string_lossy().into_owned()}
    }
    pub(super) fn allowed(&self,n:&str)->bool{
        guard::valid(n)&&(!self.remote||guard::allowed(n))
    }
    pub(super) fn file(&self,name:&str)->Result<File>{self.checked_file(name,false)}
    pub(super) fn reviewed(&self,name:&str)->Result<File>{
        if self.remote{return Err(denied())}
        self.checked_file(name,true)
    }
    fn checked_file(&self,name:&str,link:bool)->Result<File>{
        let raw=name.trim_matches(['"','\'']).replace('\\',"/");
        let root=self.label.replace('\\',"/");
        let prefix=format!("{}/",root.trim_end_matches('/'));
        let rel=if self.remote{
            if raw.starts_with("hub-git/"){raw.strip_prefix(&prefix).ok_or_else(denied)?}else{&raw}
        }else if raw.get(..prefix.len()).is_some_and(|p|p==prefix||cfg!(windows)&&p.eq_ignore_ascii_case(&prefix)){
            &raw[prefix.len()..]
        }else{&raw};
        if rel.len()>4096||!rel.split('/').all(|n|self.allowed(n)){return Err(denied())}
        let full=self.dir.join(rel);
        let _=files::directory(full.parent().ok_or_else(bad)?).map_err(|_|denied())?;
        if let Ok(m)=full.symlink_metadata(){
            if !(link&&m.is_symlink())&&plain(&full).is_none(){return Err(denied())}
        }
        if self.remote{guard::check_target(&full)?}
        Ok(File{rel:rel.into(),full})
    }
}

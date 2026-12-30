use super::*;
impl Input{
    pub(super) fn original(&self,scope:&Scope,v:&V)->Checked<()>{
        let path=Path::new(&scope.cwd).join(s(&v["path"]));
        let bytes=files::read(&path,128000).ok().flatten().ok_or_else(stale)?;
        let source=std::str::from_utf8(&bytes).map_err(|_|bad())?;
        if v["digest"]!=digest(&bytes)||source.replace("\r\n","\n")!=self.test.replace("\r\n","\n"){
            return Err(stale())
        }
        Ok(())
    }
    pub fn valid(&self,edits:&V)->bool{
        edits.as_object().is_some_and(|m|!m.is_empty()&&m.len()<=16&&
            m.iter().all(|(name,v)|self.modes.contains_key(name)&&v.is_string()&&self.files[name]!=*v&&
                s(v).len()<=64000&&!s(v).contains('\0')&&crate::redaction::clean(s(v),"")==s(v))&&
            m.values().map(|v|s(v).len()).sum::<usize>()<=128000)
    }
    pub fn write(&self,scope:&Scope,edits:&V,dir:&Path)->Checked<()>{
        if !self.valid(edits){return Err(bad())}
        plan::snapshot::git::extract(&scope.cwd,&self.tree,dir)?;
        for (name,file) in edits.as_object().ok_or_else(bad)?{
            let path=dir.join(name);
            if !files::directory(path.parent().ok_or_else(bad)?).unwrap_or(false){return Err(stale())}
            if files::read(&path,64000).ok().flatten().as_deref()!=Some(s(&self.files[name]).as_bytes()){return Err(stale())}
            std::fs::write(path,s(file)).map_err(|_|unavailable())?;
        }
        Ok(())
    }
}

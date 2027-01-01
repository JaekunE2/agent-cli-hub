use super::*;

pub(super) struct Ledger{
    pub project:String,pub rows:Vec<V>,path:PathBuf,raw:Option<Vec<u8>>
}
pub(super) fn project(scope:&Scope,b:&V)->Option<String>{
    let projects=crate::projects::snapshot()?;
    let mut active=projects.iter().filter(|p|p["archivedAt"].as_i64().unwrap_or(0)==0&&p["deleted"]!=true&&
        scope.matches(text(&p["cwd"]))&&b.get("projectId").is_none_or(|id|id==&p["id"]));
    let id=active.next()?["id"].as_str()?;
    (!id.is_empty()&&active.next().is_none()).then(||id.to_owned())
}
impl Ledger{
    pub fn load(s:&Store,project:String)->Result<Self,String>{
        let local=s.home.join(".agent-cli-hub");
        let key=digest(json!([project,s.key,s.root]).to_string().as_bytes());
        let path=local.join(format!("transcripts-{key}.json"));
        let raw=if files::directory(&local)?{files::read(&path,65536)?}else{None};
        let rows:Vec<V>=serde_json::from_slice(raw.as_deref().unwrap_or(b"[]")).map_err(|_|BAD)?;
        if rows.len()>LIMIT{return Err(BAD.into())}
        Ok(Self{project,rows,path,raw})
    }
    pub fn save(&self)->Result<(),String>{
        let body=serde_json::to_vec(&self.rows).map_err(|_|BAD)?;
        if body.len()>65536{return Err(BAD.into())}
        match &self.raw{
            Some(raw)=>files::edit(&self.path,&body,raw),
            None=>{files::ensure(self.path.parent().ok_or(BAD)?)?;files::create(&self.path,&body)}
        }
    }
    pub fn visit(&mut self,scope:&Scope,mut visit:impl FnMut(&V,String),end:Instant)->Result<bool,String>{
        let count=self.rows.len();
        let mut partial=false;
        self.rows.retain(|row|{
            if Instant::now()>=end{partial=true;return true}
            let sid=text(&row["session"]);
            if !auto::valid(sid)||!scope.current(sid){return true}
            let Some(file)=read(text(&row["date"]),Selector::Digest(text(&row["file"])))else{return false};
            if file.revision!=text(&row["revision"]){return false}
            visit(row,file.body);
            true
        });
        if count!=self.rows.len(){self.save()?}
        Ok(partial)
    }
}

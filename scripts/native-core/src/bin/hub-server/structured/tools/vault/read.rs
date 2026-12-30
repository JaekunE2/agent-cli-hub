use super::*;
impl Catalog{
    pub async fn read(&self,args:V)->Result<V>{
        let prior=self.clone();
        spawn_blocking(move||{
            let key=text(&args["name"]);
            if !prior.skills.iter().any(|s|s==key){return Err(BLOCKED)}
            let active=load().filter(|c|c.root==prior.root && c.skills.iter().any(|s|s==key)).ok_or(BLOCKED)?;
            let path=args.get("file").map_or("SKILL.md",text);
            if Path::new(path).is_absolute() || path.contains(':'){return Err(INVALID)}
            let root=active.root.join(key);
            let roots=[root.to_str().ok_or(INVALID)?.to_owned()];
            let (file,rel)=workspace::path::resolve(&roots,path)?;
            let data=files::read(&file,48000).map_err(|_|INVALID)?.ok_or(INVALID)?;
            let body=std::str::from_utf8(&data).map_err(|_|INVALID)?;
            if body.contains('\0'){return Err(INVALID)}
            Ok(json!({"name":key,"path":rel,"text":body}))
        }).await.map_err(|_|IO)?
    }
}

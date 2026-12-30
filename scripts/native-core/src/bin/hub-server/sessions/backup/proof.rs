use super::*;
pub(in crate::sessions) struct Proof{
    config:V,
    verified:Option<(V,fs::File)>
}
impl Proof{
    pub(in crate::sessions) fn prepare(src:&Source)->Result<Self>{
        let _guard=ACCESS.try_write().map_err(|_|ERROR)?;
        let cfg=config()?;
        let verified=if let Some(v)=copy(src,None)?{
            let path=target(text(&cfg["folder"]))?.join(text(&v["name"]));
            let f=paths::open(&path)?;
            if f.metadata().map_err(|_|ERROR)?.len()!=v["compressed"].as_u64().ok_or(ERROR)?{return Err(ERROR)}
            Some((v,f))
        }else{None};
        Ok(Self{config:cfg,verified})
    }
    pub(in crate::sessions) fn confirm(&self)->Result<()>{
        if config()?!=self.config{return Err(ERROR)}
        if let Some((v,file))=&self.verified{
            let path=target(text(&self.config["folder"]))?.join(text(&v["name"]));
            if cache::Key::of(&path,file)?!=cache::Key::of(&path,&paths::open(&path)?)?{return Err(ERROR)}
        }
        Ok(())
    }
}

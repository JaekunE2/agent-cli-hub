use super::*;
mod actions;
mod relocate;
fn norm(p:&Path)->String{
    let s=p.to_string_lossy();
    if cfg!(windows){s.to_lowercase()}else{s.into_owned()}
}
pub(super) fn session_path(cwd:&str)->Option<PathBuf>{
    let cwd=if cfg!(windows){cwd.strip_prefix(r"\\?\").unwrap_or(cwd)}else{cwd};
    files::absolute(cwd).ok()
}
pub(super) fn folder(cwd:&Path)->String{
    static OTHER:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"[^\p{L}\p{N}_-]").unwrap());
    let name=cwd.file_name().map(|s|norm(Path::new(s))).unwrap_or_else(||"root".into());
    let name=cut(&OTHER.replace_all(&name,"_"),48);
    format!("{name}-{}",hash(&norm(cwd)))
}
pub(super) struct Store{
    pub home:PathBuf,config:PathBuf,cfg:V,original:Option<Vec<u8>>,base:Option<PathBuf>,
    pub cwd:PathBuf,pub key:String,pub root:Option<PathBuf>
}
impl Store{
    pub fn load(b:&V)->Result<Self,String>{
        let raw=std::env::var_os("USERPROFILE").or_else(||std::env::var_os("HOME")).ok_or(BAD)?;
        let home=files::absolute(raw.to_str().ok_or(BAD)?)?;
        let data=home.join(".agent-cli-hub");
        let config=data.join("memory-paths.json");
        let original=if files::directory(&data)?{files::read(&config,1<<20)?}else{None};
        let cfg:V=serde_json::from_slice(original.as_deref().unwrap_or(b"{}")).map_err(|_|BAD)?;
        if !cfg.is_object(){return Err(BAD.into())}
        let cwd=match b.get("cwd"){
            Some(v)=>files::absolute(text(v)).map_err(|_|INVALID)?,
            None if b.is_null()||matches!(text(&b["action"]),"location"|"relocate")=>PathBuf::new(),
            _=>return Err(INVALID.into())
        };
        let key=if cwd.as_os_str().is_empty(){"default".into()}else{folder(&cwd)};
        let get=|name:&str,fallback:Option<PathBuf>|match cfg.get(name){
            Some(V::Null)=>Ok(None),Some(v)=>files::absolute(text(v)).map(Some),None=>Ok(fallback)
        };
        let default=Some(data.join("Project Memory"));
        let base=if key=="default"{default}else{get("default",default)?};
        let root=get(&key,base.clone())?;
        Ok(Self{home,config,cfg,original,base,cwd,key,root})
    }
    pub fn dir(&self,create:bool)->Result<Option<PathBuf>,String>{
        let Some(root)=&self.root else{return Ok(None)};
        let dir=root.join(&self.key);
        if create{
            files::ensure(self.config.parent().ok_or(BAD)?)?;
            files::ensure(root)?;
            files::ensure(&dir)?;
        }
        Ok(files::directory(&dir)?.then_some(dir))
    }
}

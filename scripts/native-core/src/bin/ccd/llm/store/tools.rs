use super::*;
mod signature;
use signature::allowed;
mod manage;
mod approved;
pub(in crate::llm) use approved::load as approved;
pub(in crate::llm) use manage::run as manage;

pub(in crate::llm) fn catalog(root:&std::path::Path)->Result<V>{
    let dir=root.join("llm-tools");
    let mut items=vec![];
    if dir.try_exists().map_err(|_|BAD)?{
        directory(&dir)?;
        for item in fs::read_dir(&dir).map_err(|_|BAD)?.take(48).flatten(){
            if let Ok(tool)=Tool::load(&dir,&item.file_name().to_string_lossy()){
                let mut v=tool.details();
                v.as_object_mut().ok_or(BAD)?.remove("description");
                items.push(v)
            }
        }
    }
    Ok(V::Array(items))
}

struct Tool{
    path:PathBuf,
    before:Vec<u8>,
    meta:V,
    code:String,
    hash:String,
}
impl Tool{
    fn load(folder:&Path,name:&str)->Result<Self>{
        if !allowed(name){return Err(BAD.into())}
        let root=folder.join(name);
        let path=root.join("tool.json");
        let before=read(&path,256*1024)?.ok_or(BAD)?;
        let meta:V=serde_json::from_slice(&before).map_err(|_|BAD)?;
        let file=signature::source(&meta,name).ok_or(BAD)?;
        let code=read(&root.join(file),1024*1024)?.ok_or(BAD)?;
        let code=String::from_utf8(code).map_err(|_|BAD)?;
        let hash=signature::hash(&meta,&code);
        Ok(Self{path,before,meta,code,hash})
    }
    fn details(&self)->V{
        json!({"name":self.meta["name"],"description":self.meta["description"],
            "language":self.meta["language"],"approved":signature::approved(&self.meta,&self.hash)})
    }
    fn approve(mut self)->Result<()>{
        self.meta["approvedHash"]=json!(self.hash);
        self.meta["approvedBy"]=json!("user");
        self.meta["approvedAt"]=json!(chrono::Utc::now().to_rfc3339());
        let contents=serde_json::to_vec_pretty(&self.meta).map_err(|_|BAD)?;
        disk::save(&self.path,Some(&self.before),&contents)
    }
}

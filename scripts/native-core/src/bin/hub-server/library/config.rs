use super::*;
pub struct Config{
    pub data:PathBuf,pub root:PathBuf,pub raw:Value,pub binding:String,pub external:bool
}
const NAME:&str="shared-library.json";
pub fn load()->Result<Config,String>{
    let data=std::env::current_dir().map_err(|_|BAD)?.join("data");
    let raw=if files::directory(&data)?{
        if let Some(bytes)=files::read(&data.join(NAME),1048576)?{
            serde_json::from_slice(&bytes).map_err(|_|BAD)?
        }else{json!({})}
    }else{json!({})};
    if !raw.is_object(){return Err(BAD.into())}
    let external=raw.get("external").is_some();
    let root=if external{files::absolute(text(&raw["external"]))?}
        else{raw.get("parent").map(|v|files::absolute(text(v))).transpose()?
            .unwrap_or_else(||data.clone()).join("Hub Wiki")};
    let name=root.to_str().ok_or(BAD)?;
    let binding=digest(format!("{}{name}",if external{"external:"}else{""}).as_bytes());
    let journal=data.join(format!("wiki-pending-{binding}.json"));
    if !external&&journal.try_exists().map_err(|_|BAD)?{
        super::compile::recover(&journal,&root).map_err(|_|"위키 복구 작업이 남아 있습니다.")?;
    }
    Ok(Config{data,raw,root,binding,external})
}
impl Config{
    // A missing project follows the default. An explicit empty agent blocks sharing.
    pub(crate) fn learning(&self,key:&str)->(&Value,bool){
        let local=self.raw["projects"].get(key);
        let target=local.unwrap_or(&self.raw["defaultAgent"]);
        let include=self.raw["includeRequests"].get(key).map_or_else(
            ||local.is_none()&&self.raw["defaultIncludeRequests"]==true,|v|v==true);
        (target,!text(target).is_empty()&&include)
    }
    pub fn set(mut self,b:&Value,token:&str)->Output{
        if b["action"]=="recall"{self.raw["recall"]=json!(b["enabled"]==true)}
        else if b["action"]=="auto-learning"{
            let agent=text(&b["agent"]);
            if !matches!(agent,""|"codex"|"claude"|"agy"){return Err("AI를 다시 선택하세요.".into())}
            if agent.is_empty(){
                if let Some(map)=self.raw.as_object_mut(){
                    map.remove("defaultAgent");
                    map.remove("defaultIncludeRequests");
                }
            }else{
                self.raw["defaultAgent"]=json!(agent);
                self.raw["defaultIncludeRequests"]=json!(b["includeRequests"]==true);
            }
        }
        else{
            let map=self.raw.as_object_mut().ok_or(BAD)?;
            for key in ["external","parent","includeRequests"]{map.remove(key);}
            if let Some(projects)=map.get_mut("projects").and_then(Value::as_object_mut){
                projects.retain(|_,agent|agent=="");
            }
            self.raw["recall"]=json!(false);
            if b.get("parent")!=Some(&Value::Null){
                let p=files::absolute(text(&b["parent"]))?;
                if !files::directory(&p)?{return Err("로컬 보관함 폴더를 선택하세요.".into())}
                if b["action"]=="inspect"{
                    external::list(&p,token)?;
                    self.raw["external"]=json!(p);
                }else{
                    let direct=p.ends_with("Hub Wiki")&&!files::directory(&p.join(".obsidian"))?;
                    let parent=if direct{p.parent().ok_or(BAD)?}else{p.as_path()};
                    files::ensure(&parent.join("Hub Wiki"))?;
                    self.raw["parent"]=json!(parent);
                }
            }
        }
        files::ensure(&self.data)?;
        files::atomic(&self.data.join(NAME),self.raw.to_string().as_bytes())?;
        Ok(json!({"ok":true}))
    }
}
pub use super::external::vaults;

use super::*;
use std::collections::HashSet;
pub const PROTECTED:Fail=(Code::CONFLICT,"인증 정보가 필요한 항목은 원본에 남겨 두었습니다. 공통 자원 편집기에서 직접 추가하세요.");
pub fn safe_server(cfg:&V,token:&str)->bool{
    let view=mcp::public("",cfg,token);
    s(cfg,"bearer_token").is_empty() && s(cfg,"bearer_token_env_var").is_empty() && !view.to_string().contains("••••") &&
        (cfg["command"].as_str().is_some_and(|s|!s.is_empty())||!s(cfg,"url").is_empty())
}
pub struct Skills{
    all:bool,seen:HashSet<String>,excluded:HashSet<String>,
}
impl Skills{
    pub fn new(root:&Path,meta:&V,all:bool)->R<Self>{
        Ok(Self{all,seen:names(&root.join("skills"))?.iter().map(|n|n.to_lowercase()).collect(),
            excluded:meta["removedSkills"].as_array().into_iter().flatten().filter_map(V::as_str).map(str::to_lowercase).collect()})
    }
    pub fn add(&mut self,dir:&Path,cli:&str,b:&V,out:&mut Vec<V>){
        for n in names(dir).unwrap_or_default(){
            if self.all&&self.excluded.contains(&n.to_lowercase()){continue}
            if !self.all&&!b["skills"].as_array().is_some_and(|v|v.iter().any(|s|s==&n)){continue}
            let src=dir.join(&n);
            if !files::directory(&src).unwrap_or(false)||!crate::settings::check(&src.join("SKILL.md"),false).unwrap_or(false){continue}
            if !self.seen.insert(n.to_lowercase()){continue}
            out.push(json!({"cli":cli,"kind":"skill","name":n,"src":src,"action":"copy"}))
        }
    }
    pub fn shared(&mut self,b:&V,out:&mut Vec<V>){
        if let Some(home)=std::env::var_os(if cfg!(windows){"USERPROFILE"}else{"HOME"}){
            self.add(&PathBuf::from(home).join(".agents/skills"),"shared",b,out)
        }
        if let Ok(cwd)=std::env::current_dir(){
            if cwd.file_name().is_some_and(|d|d=="hub"){
                if let Some(repo)=cwd.parent(){self.add(&repo.join("skills"),"hub",b,out)}
            }
        }
    }
}

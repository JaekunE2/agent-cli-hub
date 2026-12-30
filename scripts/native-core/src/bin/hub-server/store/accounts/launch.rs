use super::*;
use crate::library::files;
use std::{path::PathBuf,process::Command};

pub(super) fn invalid()->Fail{
    fail(Code::BAD_REQUEST,"지정된 CLI 계정과 등록 정보를 확인하세요.")
}

pub(in crate::store) enum Binding{Codex(PathBuf),Gemini(String)}
impl Binding{
    pub(in crate::store) fn apply(self,cmd:&mut Command){
        match self{
            Self::Codex(home)=>{
                cmd.env_remove("OPENAI_API_KEY").env_remove("CODEX_API_KEY").env("CODEX_HOME",home);
            }
            Self::Gemini(key)=>{
                cmd.env("HUB_APP_AGY_PROVIDER","gemini").env("GEMINI_API_KEY",&key).env("GOOGLE_API_KEY",key);
            }
        }
    }
}

pub(in crate::store) fn bind(app:&V,action:&V,settings:&V)->Result<Option<Binding>,Fail>{
    let key=text(&action["accountSetting"]);
    if key.is_empty(){return Ok(None)}
    inspect::settings::validate(&app["settings"]).map_err(|_|invalid())?;
    let mut fields=rows(&app["settings"]).iter().filter(|s|s["key"]==key);
    let field=fields.next().ok_or_else(invalid)?;
    if fields.next().is_some()||field["type"]!="cli-account"||!text(&field["default"]).is_empty(){
        return Err(invalid())
    }
    let id=text(&settings[key]);
    if id.is_empty(){return Ok(None)}
    if app["env"][key]!=id{return Err(invalid())}
    profile(text(&settings[text(&field["cliSetting"])]),id).map(Some)
}
pub(super) fn profile(agent:&str,id:&str)->Result<Binding,Fail>{
    let path=|s:&V|files::absolute(text(s)).map_err(|_|invalid());
    let binding=match agent{
        "codex"=>{
            let p=path(&registry::selected("codex",id)?["authPath"])?;
            let home=p.parent().ok_or_else(invalid)?;
            if p.file_name()!=Some("auth.json".as_ref())||!files::directory(home).unwrap_or(false){return Err(invalid())}
            let n=p.symlink_metadata().map_err(|_|invalid())?.len();
            if n==0||crate::archive::file::checked(&p,n).is_none(){return Err(invalid())}
            Binding::Codex(home.to_owned())
        }
        "agy"=>{
            let a=registry::selected("gemini",id)?;
            let mut k=text(&a["apiKey"]).trim().to_owned();
            if k.is_empty(){
                let p=path(&a["keyPath"])?;
                if !files::directory(p.parent().ok_or_else(invalid)?).unwrap_or(false){return Err(invalid())}
                let b=files::read(&p,4096).ok().flatten().ok_or_else(invalid)?;
                k=std::str::from_utf8(&b).map_err(|_|invalid())?.trim().to_owned();
            }
            if k.is_empty()||k.len()>4096||!k.bytes().all(|b|b.is_ascii_alphanumeric()||b"-_.".contains(&b)){
                return Err(invalid())
            }
            Binding::Gemini(k)
        }
        _=>return Err(invalid())
    };
    Ok(binding)
}

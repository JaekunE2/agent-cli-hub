use super::*;
use crate::library::files;
use launch::{Binding,invalid};

// Only launch configuration sees a selected profile. Never put it in term metadata.
pub(crate) fn configure(agent:&str,id:&str,env:&mut V)->Result<(),Fail>{
    if id.is_empty()||id=="default"{return Ok(())}
    if !valid(agent,id){return Err(invalid())}
    if agent=="claude"{
        let record=registry::load()?.into_iter().find(|r|r.provider()==Some(agent)&&r.id.as_deref()==Some(id))
            .ok_or_else(invalid)?;
        let kind=record.kind.as_deref().ok_or_else(invalid)?;
        let acc=registry::selected(kind,id)?;
        let path=|key:&str|files::absolute(text(&acc[key])).map_err(|_|invalid());
        if kind=="claude"{
            let p=path("credentialsPath")?;
            let home=p.parent().ok_or_else(invalid)?;
            if p.file_name()!=Some(".credentials.json".as_ref())||!files::directory(home).unwrap_or(false){return Err(invalid())}
            let len=p.symlink_metadata().map_err(|_|invalid())?.len();
            if len==0||crate::archive::file::checked(&p,len).is_none(){return Err(invalid())}
            env["CLAUDE_CONFIG_DIR"]=json!(home);
        }else{
            let mut token=text(&acc["token"]).trim().to_owned();
            if token.is_empty(){
                let p=path("tokenPath")?;
                if !files::directory(p.parent().ok_or_else(invalid)?).unwrap_or(false){return Err(invalid())}
                let bytes=files::read(&p,16384).ok().flatten().ok_or_else(invalid)?;
                token=std::str::from_utf8(&bytes).map_err(|_|invalid())?.trim().to_owned();
            }
            if token.is_empty()||token.len()>16384||!token.bytes().all(|b|b.is_ascii_graphic()){return Err(invalid())}
            env["CLAUDE_CODE_OAUTH_TOKEN"]=json!(token);
        }
    }else{
        match launch::profile(agent,id)?{
            Binding::Codex(path)=>{
                profile::prepare(&path);
                env["CODEX_HOME"]=json!(path);
            }
            Binding::Gemini(key)=>{
                env["GOOGLE_API_KEY"]=json!(key);
                env["GEMINI_API_KEY"]=json!(key)
            }
        }
    }
    Ok(())
}

use super::*;
mod config;
mod sync;
pub(crate) use sync::{install_learned,learned_active,learning_vault};
mod revision;
mod import;
pub fn run(key:&str,post:bool,b:&V,token:&str)->R<V>{
    if key=="dir"{return config::select(b,token)}
    let root=vault()?;
    config::validate(&root)?;
    let path=root.as_path();
    let checkpoint=if post&&matches!(key,"skill"|"mcp"){
        if let Some(view)=revision::review(path,key,b,token)?{return Ok(view)}
        revision::Checkpoint::capture(path,key,b)?
    }else{None};
    match (key,post){
        ("",false)=>return state::read(path,token),
        ("cli",false)=>return Ok(json!({"ok":true,"cliData":inspect::one(path,s(b,"cli"),token)?})),
        ("skill",false)=>{
            let n=name(b)?;
            let body=text(&path.join("skills").join(n).join("SKILL.md"))?.ok_or(MISS)?;
            return Ok(json!({"ok":true,"content":body,"name":n}))
        }
        ("gather"|"import",_)=>return import::run(path,b,key=="gather",post,token),
        ("open-dir",true)=>return config::open(path),
        ("autoload",true)=>{
            let (f,mut m)=object(path.join("manifest.json"))?;
            m["autoLoad"]=json!(b["enabled"].as_bool().ok_or(BAD)?);
            f.save(&m)?
        }
        ("skill"|"harness",true)=>{
            config::init(path)?;
            documents::change(path,b,key=="skill")?
        }
        ("mcp",true)=>{
            config::init(path)?;
            mcp::change(path,b)?
        }
        ("sync/preview",true)=>return sync::preview(path,b,token),
        ("sync",true)=>if b["preview"]==true{return Err(BAD)},
        _=>return Err(PENDING),
    }
    let report=if key=="sync"||b["sync"]==true{
        let apply=||sync::apply(path,key,b,token);
        Some(if let Some(previous)=checkpoint{previous.sync(apply)?}else{apply()?})
    }else{None};
    Ok(json!({"ok":true,"state":state::read(path,token)?,"report":report}))
}

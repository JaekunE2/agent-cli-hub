use super::*;
pub(super) mod preview;
mod agy;
pub(crate) use agy::swap::google_logins;
pub(crate) use agy::benefits_router as agy_benefits_router;
mod research;
pub(crate) use research::router as research_router;
pub(crate) mod gpu;
pub(crate) mod converter;
use std::{env,path::PathBuf};

pub(super) fn get(h:&Hub,path:&str,body:Option<V>,relay:bool,terms:&[V])->Result<V>{
    match path{
        "/api/agy/swap" if !relay&&h.dashboard.agy=>agy::swap::change(body,terms),
        "/api/agy/benefits"|"/api/agy/quota"|"/api/agy/usage"|"/api/agy/benefits/config"=>{
            if !h.dashboard.agy{return Ok(json!({"ok":true,"disabled":true}))}
            agy::run(path,body,relay)
        }
        "/api/dots/status" if !relay&&h.port==7777=>crate::remote::dots::status().map_err(|e|e.0),
        "/api/dots/status"=>dots(),
        "/api/preview" if !relay=>preview::get(body.as_ref().ok_or(BAD)?,terms),
        "/api/research" if !relay=>research::get(),
        "/api/gpu"=>{crate::events::gpu_open();gpu::get(h.port,relay)},
        "/api/converter-kit"=>converter::get(body.as_ref().ok_or(BAD)?,relay,h.port),
        _=>Err(StatusCode::NOT_IMPLEMENTED)
    }
}
fn dots()->Result<V>{
    let home=PathBuf::from(env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).ok_or(IO)?);
    let bin=home.join(".local/bin");
    let has=|name:&str|crate::history::files::plain(&bin.join(format!("{name}{}",env::consts::EXE_SUFFIX))).is_some_and(|m|m.is_file());
    let cli=has("chatgpt-dot-cli");
    let mcp=has("chatgpt-dot-cli-mcp");
    let step=|name:&str,ok:bool|json!({"id":name,"label":name,"done":ok,"detail":if ok{"설치됨"}else{"찾지 못함"}});
    let uv=env::var_os("PATH").is_some_and(|v|env::split_paths(&v).any(|p|p.join(format!("uv{}",env::consts::EXE_SUFFIX)).is_file()));
    let done=u32::from(cli)+u32::from(mcp)+u32::from(uv);
    Ok(json!({"ok":true,"installationOnly":true,"progress":{"done":done,"total":3,"percent":done*100/3},
        "steps":[step("uv",uv),step("cli",cli),step("mcp-bin",mcp)],"accounts":[],"mcps":{}}))
}

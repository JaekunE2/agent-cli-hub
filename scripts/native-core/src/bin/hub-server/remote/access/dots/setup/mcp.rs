use super::*;
mod edit;
mod write;
pub(super) use write::register;
pub(super) fn path(id:&str)->Result<PathBuf>{
    Ok(profiles::user()?.join(match id{
        "claude"=>".claude.json","codex"=>".codex/config.toml","agy"=>".gemini/config/mcp_config.json",_=>return Err(INVALID)
    }))
}
pub(super) fn scan(path:&Path,id:&str)->Result<Vec<String>>{
    if !profiles::clean(path){return Ok(vec![])}
    let body=files::read(path,2<<20).map_err(|_|IO)?.ok_or(IO)?;
    let raw=std::str::from_utf8(&body).map_err(|_|IO)?.trim_start_matches('\u{feff}');
    let d=if id=="codex"{toml::from_str::<V>(raw).map_err(|_|IO)?}else{serde_json::from_str(raw).map_err(|_|IO)?};
    let mut out=vec![];
    let k=if id=="codex"{"mcp_servers"}else{"mcpServers"};
    if let Some(m)=d[k].as_object(){
        for (name,v) in m{
            let lower=name.to_ascii_lowercase().replace('_',"-");
            if (lower.starts_with("chatgpt-dot")||lower=="dot"||lower.starts_with("dot-")||
                text(&v["command"]).contains("chatgpt-dot-cli-mcp"))&&profiles::mcp_name(name){out.push(name.clone())}
        }
    }
    Ok(out)
}

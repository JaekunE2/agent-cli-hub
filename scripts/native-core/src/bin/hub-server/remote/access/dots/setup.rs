use super::*;
mod actions;
pub(super) use actions::run;
mod mcp;
pub(crate) fn status()->Result<V>{
    let cli=profiles::bin("chatgpt-dot-cli")?;
    let mcp=profiles::bin("chatgpt-dot-cli-mcp")?;
    let accounts=profiles::accounts()?;
    let mut mcps=json!({});
    let mut steps=vec![];
    let mut step=|id:&str,label:&str,done:bool,detail:&str|{
        steps.push(json!({"id":id,"label":label,"done":done,"detail":detail}))
    };
    for (id,label,ok) in [("uv","uv 패키지 도구",uv().is_ok()),("cli","chatgpt-dot-cli 설치",profiles::clean(&cli)),
        ("mcp-bin","chatgpt-dot-cli-mcp 바이너리",profiles::clean(&mcp))]{
        step(id,label,ok,if ok{"설치됨"}else{"미설치"})
    }
    let n=accounts.iter().filter(|a|a["hasAuth"]==true).count();
    step("auth","ChatGPT (Codex) 계정 로그인",n>0,if n>0{"인증 파일 확인됨"}else{"로그인 필요 (codex login)"});
    for (id,label) in [("claude","Claude Code"),("codex","Codex"),("agy","Antigravity")]{
        let path=mcp::path(id)?;
        let entries=mcp::scan(&path,id).unwrap_or_default();
        let ok=!entries.is_empty();
        step(&format!("mcp-{id}"),&format!("{label} MCP 등록"),ok,&if ok{entries.join(", ")}else{"미등록".into()});
        mcps[id]=json!({"registered":ok,"entries":entries,"configPath":path});
    }
    let done=steps.iter().filter(|s|s["done"]==true).count();
    Ok(json!({"ok":true,"progress":{"done":done,"total":steps.len(),"percent":(done*100+3)/steps.len()},
        "steps":steps,"accounts":accounts,"mcps":mcps,"cliBin":cli,"mcpBin":mcp}))
}
fn uv()->Result<PathBuf>{
    let name=format!("uv{}",env::consts::EXE_SUFFIX);
    let p=profiles::bin("uv")?;
    if profiles::clean(&p){return Ok(p)}
    #[cfg(not(test))]
    if let Some(paths)=env::var_os("PATH"){
        for path in env::split_paths(&paths){
            let exe=path.join(&name);
            if path.is_absolute()&&profiles::clean(&exe){return Ok(exe)}
        }
    }
    let _=name;
    Err((Code::SERVICE_UNAVAILABLE,"uv 설치 위치를 확인하세요."))
}

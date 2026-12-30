use super::*;
use std::env;

// Resolve a fixed CLI from the host's search path, never from the app working directory.
pub(crate) fn resolve(agent:&str,args:V)->Result<V,Fail>{
    let agent=if agent=="cursor"{"cursor-agent"}else{agent};
    let paths=env::var_os("PATH").ok_or_else(offline)?;
    let name=if cfg!(windows){format!("{agent}.exe")}else{agent.to_owned()};
    let paths:Vec<_>=env::split_paths(&paths).filter(|p|p.is_absolute()).collect();
    if let Some(file)=paths.iter().map(|p|p.join(&name)).find(|p|p.is_file()){
        return Ok(json!({"cmd":file,"args":args}))
    }
    #[cfg(windows)]
    if matches!(agent,"codex"|"claude"|"cursor-agent"|"agy"){
        let root=env::var_os("SystemRoot").ok_or_else(offline)?;
        let cmd=Path::new(&root).join("System32").join("cmd.exe");
        if let Some(path)=paths.iter().map(|p|p.join(format!("{agent}.cmd"))).find(|p|p.is_file()){
            if !cmd.is_absolute()||path.to_str().is_none_or(|s|s.contains(['&','|','<','>','%','!','^','"','\r','\n'])){
                return Err(offline())
            }
            let mut argv=vec![json!("/d"),json!("/c"),json!(path)];
            argv.extend_from_slice(rows(&args));
            return Ok(json!({"cmd":cmd,"args":argv}))
        }
    }
    Err(fail(Code::CONFLICT,"선택한 CLI 실행 파일을 찾지 못했습니다."))
}

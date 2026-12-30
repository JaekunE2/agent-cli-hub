use super::*;
use std::io::IsTerminal;
mod execution;
mod arguments;
mod permission;
const BAD:&str="사용자가 승인한 도구, 한 개의 작업 폴더, 로컬 모델과 실행 파일을 확인하세요.";
const DENIED:&str="도구 실행은 허브 PC의 대화형 터미널에서 매번 직접 승인해야 합니다.";

pub(super) struct Approved{
    name:String,dir:PathBuf,cwd:PathBuf,exe:PathBuf,meta:V,
    _image:fs::File,
}

impl Approved{
    pub(super) fn load(a:&Args,roots:&[PathBuf],dir:&Path,server:&network::Endpoint,specs:&mut V)->Result<Option<Self>>{
        let selected=a.get("agent-tools");
        if matches!(selected,""|"metadata"){return Ok(None)}
        let name=selected.strip_prefix("approved:").ok_or(BAD)?;
        if !server.loopback()||!a.has("root")||roots.len()!=1||
            list(specs).iter().any(|s|s["function"]["name"]==name)||
            name.starts_with("hub_")||matches!(name,"delete"|"exec"|"write_file"|"edit_file"|
                "create_tool"|"read_tool"|"run_command"|"pip_install"|"update_rules"){return Err(BAD.into())}
        let (meta,_,_,_)=store::approved(dir,name)?;
        let exe=PathBuf::from(a.need("tool-program")?);
        let file=exe.file_name().and_then(|s|s.to_str()).ok_or(BAD)?.to_ascii_lowercase();
        let stem=file.strip_suffix(".exe").unwrap_or(&file);
        if !exe.is_absolute()||cfg!(windows)&&!file.ends_with(".exe")||
            !matches!((text(&meta["language"]),stem),("python","python"|"python3")|("node","node"))||
            !arguments::valid(&meta){return Err(BAD.into())}
        let _image=store::pinned(&exe)?;
        specs.as_array_mut().ok_or(BAD)?.push(json!({"type":"function","function":{
            "name":name,"description":meta["description"],"parameters":meta["parameters"]
        }}));
        Ok(Some(Self{name:name.to_owned(),cwd:roots[0].clone(),dir:dir.to_owned(),exe,meta,_image}))
    }
    pub(super) fn matches(&self,f:&V)->bool{f["name"]==self.name}
    pub(super) fn preflight(&self,dry:bool)->Result<()>{
        if dry{
            print(&json!({"tool":self.name,"approved":true,"executed":false,"confirmationRequired":true}));
            return Ok(())
        }
        if !std::io::stdin().is_terminal()||!std::io::stderr().is_terminal()||
            ["HUB_SIDECHAT_DEPTH","HUB_RELAY","SSH_CONNECTION","SSH_CLIENT","ACH_TERM_ID","CCD_TERM_ID"]
                .iter().any(|k|env::var_os(k).is_some()){return Err(DENIED.into())}
        Ok(())
    }
}

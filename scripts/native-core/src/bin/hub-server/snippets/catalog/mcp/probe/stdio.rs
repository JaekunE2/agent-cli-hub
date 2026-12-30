use super::*;
use std::process::{Command,Stdio};
mod launch;
mod inspect;
mod handshake;
pub(super) struct Plan{
    pub(super) label:&'static str,
    pub(super) identity:Vec<String>,
    exe:PathBuf,
    args:Vec<String>,
    guards:Vec<fs::File>,
}

impl Plan{
    pub(super) fn checked(cfg:&V)->R<Self>{
        if cfg["managed"]!=true||cfg["enabled"]==false{return Err(confirm::DENIED)}
        let mut identity=vec![];
        let mut guards=vec![];
        launch::environment(cfg)?;
        let command=s(cfg,"command");
        let stem=Path::new(command).file_stem().and_then(|n|n.to_str()).ok_or(BAD)?.to_ascii_lowercase();
        let args=cfg["args"].as_array().into_iter().flatten()
            .map(|v|v.as_str().filter(|a|!a.chars().any(char::is_control)).map(String::from).ok_or(BAD))
            .collect::<R<Vec<_>>>()?;
        if args.len()>64||args.iter().map(String::len).sum::<usize>()>16384{return Err(BAD)}
        let label=if stem=="node"||stem=="python"||stem=="python3"{
            let file=inspect::check(args.first().ok_or(BAD)?,&mut identity,&mut guards,true)?;
            let ext=file.extension().and_then(|s|s.to_str()).ok_or(BAD)?;
            match (stem.as_str(),ext){
                ("node","mjs"|"cjs"|"js")=>"Node.js · 등록된 로컬 MCP 스크립트 실행",
                ("python"|"python3","py")=>"Python · 등록된 로컬 MCP 스크립트 실행",
                _=>return Err(confirm::DENIED),
            }
        }else if stem.split(['-','_','.']).any(|part|part=="mcp"){
            "등록된 로컬 MCP 실행 파일 시작"
        }else{return Err(confirm::DENIED)};
        let exe=inspect::check(command,&mut identity,&mut guards,false)?;
        Ok(Self{label,identity,exe,args,guards})
    }
}

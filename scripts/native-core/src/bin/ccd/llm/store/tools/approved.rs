use super::*;

// Keep the exact source and manifest handles open through authorization and launch.
pub(in crate::llm) fn load(dir:&Path,name:&str)->Result<(V,PathBuf,fs::File,fs::File)>{
    let folder=dir.join("llm-tools");
    if !allowed(name){return Err(BAD.into())}
    let manifest=disk::pinned(&folder.join(name).join("tool.json"))?;
    let tool=Tool::load(&folder,name)?;
    let path=folder.join(name).join(text(&tool.meta["file"]));
    let source=disk::pinned(&path)?;
    let verified=Tool::load(&folder,name)?;
    if tool.hash!=verified.hash||tool.meta!=verified.meta||verified.meta["approvedBy"]!="user"||
        verified.meta["approvedHash"]!=verified.hash{
        return Err("현재 버전에 대한 사용자 승인이 필요합니다. ccd llm tools show 명령으로 내용을 확인하세요.".into())
    }
    Ok((verified.meta,path,manifest,source))
}

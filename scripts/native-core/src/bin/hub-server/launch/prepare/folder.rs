use super::*;
pub(super) fn choose(b:&V,parent:&V)->Result<PathBuf,Reply>{
    let sid=text(&b["resume"]);
    let window=text(&b["windowParent"]["sessionId"]);
    let missing=||error("MISSING_SOURCE",if b["kind"]=="agy"{
        "AGY CLI 대화와 작업 폴더를 확인할 수 없습니다. 원래 계정에서 해당 대화와 연결된 폴더 하나를 확인한 뒤 다시 여세요."
    }else{
        "원본 대화를 확인할 수 없어 새 세션을 만들지 않았습니다. 원래 CLI 계정과 대화 기록을 확인한 뒤 같은 세션을 다시 여세요."
    });
    let invalid=||error("CWD_UNAVAILABLE","원래 작업 폴더를 찾을 수 없습니다. 폴더를 원래 위치로 복원하고 다시 여세요.");
    let path=if !sid.is_empty(){
        let (agent,dir)=crate::history::resume_source(sid).ok_or_else(missing)?;
        if b["kind"]!=agent{return Err(missing())}
        if agent=="codex"{lineage::verify(sid)?}
        if dir.is_empty(){return Err(invalid())}
        dir
    }else if !window.is_empty()&&parent.is_null(){
        if crate::structured::valid_id(window)||crate::history::gemini::valid(window){
            crate::dashboard::home::workspace_dir(&json!({"sid":window}),&[]).ok_or_else(missing)?
                .to_str().ok_or_else(invalid)?.to_owned()
        }else{crate::history::resume_source(window).ok_or_else(missing)?.1}
    }else if !text(&b["cwd"]).trim().is_empty(){
        text(&b["cwd"]).trim().to_owned()
    }else if !parent.is_null(){
        text(&parent["cwd"]).to_owned()
    }else{
        std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")).map_err(|_|invalid())?
    };
    let dir=files::absolute(&path).map_err(|_|invalid())?;
    if !files::directory(&dir).unwrap_or(false){return Err(invalid())}
    Ok(dir)
}

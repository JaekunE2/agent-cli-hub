use super::*;
pub(super) fn valid(b:&V)->bool{
    let raw=text(&b["prompt"]).trim();
    let id=text(&b["requestId"]);
    id.len()==32&&id.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())&&
        !raw.is_empty()&&raw.encode_utf16().count()<=6000&&
        !raw.chars().any(|c|c.is_control()&&!matches!(c,'\n'|'\r'|'\t'))&&
        matches!(text(&b["action"]),"run"|"register")&&!text(&b["projectId"]).is_empty()&&
        (b["action"]=="run"||text(&b["taskId"]).is_empty())&&
        b.as_object().is_some_and(|m|m.iter().all(|(k,v)|match k.as_str(){
            "requestId"|"action"|"prompt"=>true,"sameScopeRevision"=>v.is_u64(),
            "projectId"|"taskId"|"version"=>v.as_str().is_some_and(|s|s.len()<=320),_=>false
        }))
}
pub(super) fn check(p:&V,b:&V)->Result<()>{
    let version=text(&b["version"]);
    let id=text(&b["taskId"]);
    if p["archivedAt"].as_u64().unwrap_or(0)>0||b["action"]=="run"&&p["pausedAt"].as_u64().unwrap_or(0)>0{
        return Err((StatusCode::CONFLICT,"일시 정지 또는 보관 상태를 확인하세요."))
    }
    if !version.is_empty()&&!rows(&p["versions"]).iter().any(|v|v["number"]==version){return Err(STALE)}
    if id.is_empty(){
        if p["planFirst"]==true&&b["action"]=="run"{return Err((StatusCode::CONFLICT,"새 작업은 프로젝트 계획을 검토한 뒤 실행하세요."))}
        if rows(&p["tasks"]).iter().any(|t|t["id"]==b["requestId"]){return Err(STALE)}
        return Ok(())
    }
    let t=rows(&p["tasks"]).iter().find(|t|t["id"]==id&&text(&t["version"])==version)
        .ok_or((StatusCode::NOT_FOUND,"현재 버전에서 작업을 찾을 수 없습니다."))?;
    if t["nativeLaunch"].is_object()||matches!(text(&t["stage"]),"review"|"merge"){return Err(FROZEN)}
    if p["planFirst"]==true&&(!t["writePaths"].is_array()||b["sameScopeRevision"]!=p["revision"]||!p["revision"].is_u64()){
        return Err((StatusCode::CONFLICT,"계획에서 담당 경로와 실행 설정을 확인하세요."))
    }
    Ok(())
}

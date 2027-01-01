use super::*;
mod file;
mod results;
pub(super) fn make(p:&V,t:&V,token:&str,source:Option<&V>)->Output{
    let mut body=format!("[프로젝트] {}\n[작업] {}",text(&p["name"]),text(&t["title"]));
    for (label,v) in [("목표",&p["goal"]),("결정",&p["decisions"]),("역할",&t["role"]),("상세",&t["detail"])]{
        if let Some(s)=v.as_str().filter(|s|!s.trim().is_empty()){
            body.push_str(&format!("\n[{label}] {s}"))
        }
    }
    for r in rows(&p["tasks"]).iter().filter(|r|rows(&t["after"]).contains(&r["id"])){
        body.push_str(&format!("\n[선행 작업 완료] {}",text(&r["title"])))
    }
    if let Some(data)=source{body.push_str(&results::results(data,p,t,token))}
    if let Some(paths)=t["writePaths"].as_array(){
        if paths.is_empty(){body.push_str("\n읽기 전용 작업입니다. 파일을 수정하지 마세요.")}
        else{body.push_str(&format!("\n수정 범위는 다음 경로로 제한됩니다. {}",t["writePaths"]))}
    }
    for s in rows(&t["checks"]){body.push_str(&format!("\n[검증] {}",text(s)))}
    if p["nativeChecks"]==true{
        body.push_str("\n현재 CLI가 지원하면 독립 조사와 검증을 읽기 전용으로 분담하세요. 변경은 직접 수행하고 다른 CLI나 API를 호출하지 마세요.");
    }
    if p["planFirst"]==true{
        body.push_str("\nCLI 계획 기능을 먼저 사용해 계획을 수립하고 필요한 승인을 받은 뒤 실행하세요.")
    }
    body.push_str("\n현재 작업 폴더와 브랜치를 유지하고 다른 작업을 보존하세요. 작업 결과와 검증 내용을 보고하세요. 사용자 답변이나 승인이 꼭 필요하면 마지막 줄에 HUB_NEEDS_INPUT: 질문 형식으로 남기고 기다리세요.");
    let rules=crate::projects::plan::harness::instruction(p,t).ok_or_else(||deny(INVALID))?;
    body.push_str(&format!("\n{rules}"));
    let refs=crate::project_memory::references(p,t,token)+
        &crate::projects::refs::catalog(p,text(&t["version"]),token,!t["apiExecution"].is_object());
    if !refs.is_empty()&&(cfg!(windows)||body.encode_utf16().count()+refs.encode_utf16().count()+2<=16000){
        body.push_str("\n\n");
        body.push_str(&refs);
    }
    let body=crate::redaction::clean(&body.replace("\r\n","\n"),token);
    if t["apiExecution"].is_object(){return Ok(json!(format!("{body}\n파일과 도구에 접근할 수 없습니다. 주어진 자료만 사용하세요.")))}
    file::prepare(body)
}

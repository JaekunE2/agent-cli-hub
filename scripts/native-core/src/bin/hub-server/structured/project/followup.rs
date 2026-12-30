use super::*;

const LOCKED:Fail=(Code::FORBIDDEN,"프로젝트 작업 화면에서 해당 작업과 전송 설정을 확인하세요.");

pub fn validate(doc:&V,b:&V)->Result<()>{
    if !doc["projectReceipt"].is_string(){return Ok(())}
    if b["action"]!="send" || doc["status"]!="done" || doc["agent"]!="local"&&!target::claude(doc) ||
        doc["allowReadTools"]!=false || doc["projectReadOnly"]!=true ||
        b.get("effort").is_some_and(|e|e!=&doc["effort"]) || !rows(&b["imagePaths"]).is_empty(){
        return Err(LOCKED)
    }
    let msg=rows(&doc["messages"]).last().ok_or(LOCKED)?;
    if msg["role"]!="assistant" || msg["secret"]==true || msg["isSecret"]==true ||
        !text(&msg["text"]).lines().any(|s|["❓","HUB_NEEDS_INPUT:","HUB_NEEDS_INPUT："]
            .iter().any(|prefix|s.trim_start().starts_with(*prefix))){return Err(LOCKED)}
    Ok(())
}

#[test]
fn allows_only_a_reply_to_a_pending_project_question(){
    let mut doc=json!({"projectReceipt":"receipt","status":"done","agent":"local","projectReadOnly":true,
        "allowReadTools":false,"effort":"high","messages":[{"role":"assistant","text":"hello"}]});
    assert!(validate(&doc,&json!({"action":"send"})).is_err());
    doc["messages"][0]["text"]=json!("결과\nHUB_NEEDS_INPUT: 다음 경로는?");
    assert!(validate(&doc,&json!({"action":"send"})).is_ok());
    assert!(validate(&doc,&json!({"action":"send","effort":"low"})).is_err());
    assert!(validate(&doc,&json!({"action":"queue"})).is_err());
    doc["messages"][0]["secret"]=json!(true);
    assert!(validate(&doc,&json!({"action":"send"})).is_err());
}

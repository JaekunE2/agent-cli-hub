use super::*;
pub(super) async fn bind(c:&Client,a:&Args,b:&mut V)->Result<()>{
    let raw=a.or("parent",&c.term);
    let parent=raw.strip_prefix("t:").unwrap_or(raw);
    let requested=a.has("same-model")||a.has("fast")||a.has("no-fast")||a.has("parent");
    if parent.is_empty()&&!requested{return Ok(())}
    let o=c.get("/api/overview").await?;
    if requested&&o["features"]["codexChildLaunch"]!=true{return Err("Hub 서버를 업데이트한 뒤 하위 세션을 시작하세요.".into())}
    if parent.is_empty()&&(a.has("fast")||a.has("no-fast"))&&!a.has("same-model")&&!a.has("parent"){return Ok(())}
    if parent.is_empty()||!parent.bytes().all(|b|b.is_ascii_digit()){return Err("상위 세션을 확인하세요.".into())}
    let t=list(&o["terms"]).iter().find(|t|t["id"]==parent&&t["exited"].is_null()&&
        t["startedAt"].is_u64()&&t["hibernation"]!=true&&t["restoring"]!=true).ok_or("상위 터미널이 변경됐습니다.")?;
    b["parentTermId"]=json!(parent);
    b["parentStartedAt"]=t["startedAt"].clone();
    if !a.has("same-model"){return Ok(())}
    if b["kind"]!="codex"||t["agent"]!="codex"||a.has("resume")||a.has("model")||a.has("effort"){
        return Err("--same-model은 모델을 지정하지 않은 새 Codex 하위 세션에서만 사용할 수 있습니다.".into())
    }
    let model=text(&t["model"]);
    if model.is_empty(){return Err("상위 모델을 확인할 수 없습니다. --model로 지정하세요.".into())}
    b["model"]=json!(model);
    if t["effort"].is_string(){b["effort"]=t["effort"].clone()}
    if matches!(text(&t["serviceTier"]),"fast"|"default"){b["serviceTier"]=t["serviceTier"].clone()}
    if !a.has("cwd")&&!a.has("cd"){
        let folder=text(&t["cwd"]);
        if !std::path::Path::new(folder).is_absolute(){return Err("상위 작업 폴더를 확인하세요.".into())}
        b["cwd"]=json!(folder)
    }
    b["rememberPreferences"]=json!(false);
    Ok(())
}

use super::*;

pub fn settings(doc: &V,b: &V) -> Result<()> {
    if num(&doc["settingsRevision"]) != num(&b["settingsRevision"]) {
        return Err((Code::CONFLICT,"다른 화면에서 실행 설정이 변경됐습니다. 서버와 모델을 다시 확인하세요."))
    }
    Ok(())
}

// Avoid network activity for duplicate delivery receipts or basic automatic settings.
pub async fn preflight(b: &V) -> Result<Option<(String,String)>> {
    let bind = matches!(text(&b["action"]),"create"|"configure");
    if !bind && !matches!(text(&b["action"]),"send"|"dot-send"|"queue") {return Ok(None)}
    if let Some(agent) = b.get("agent").filter(|s|*s!="local") {
        if bind && cli::supports(text(agent)) {return Ok(None)}
        return Err(UNSUPPORTED)
    }
    let Some(value) = b.get("effort") else {return Ok(None)};
    if value == "auto" {return Ok(None)}
    let (id,model) = if bind {
        (b.get("serverId").map_or("default",text).to_owned(),text(&b["account"]).to_owned())
    } else {
        let input = b.clone();
        let target = spawn_blocking(move|| {
            let (_,doc) = disk::visible(text(&input["id"]))?;
            if doc["agent"] != "local" {return Err(UNSUPPORTED)}
            if delivery::seen(&doc,&input)? {return Ok(None)}
            settings(&doc,&input)?;
            if doc["projectReceipt"].is_string(){project::followup::validate(&doc,&input)?;return Ok(None)}
            Ok(Some((text(&doc["serverId"]).to_owned(),text(&doc["account"]).to_owned())))
        }).await.map_err(|_| IO)??;
        let Some(pair) = target else {return Ok(None)};
        pair
    };
    let server = registry::get(&id).await?;
    let options = network::efforts(&server,&model).await?;
    if !rows(&options["efforts"]).contains(value) {return Err(bad("모델이 지원하는 추론 설정을 선택하세요."))}
    Ok((!bind).then_some((id,model)))
}

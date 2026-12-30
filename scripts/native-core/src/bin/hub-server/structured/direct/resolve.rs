use super::*;

pub struct Target {
    pub cwd: Option<String>,
    pub label:String,
}

pub async fn select(b:&mut V)->Result<Option<Target>>{
    if b["agent"]!="local"{return Ok(None)}
    let id=text(&b["account"]);
    let server=spawn_blocking(registry::servers).await.map_err(|_|IO)??
        .into_iter().find(|s| !rows(&s["models"]).is_empty() &&
            (matches!(id,""|"auto"|"default-login") || s["id"]==id))
        .ok_or_else(||bad("등록된 로컬 LLM 서버를 선택하세요."))?;
    let model=if text(&b["model"]).is_empty(){text(&server["models"][0])}else{text(&b["model"])};
    if model.is_empty() || !rows(&server["models"]).iter().any(|m|m==model){
        return Err(bad("선택한 서버에 등록된 모델을 선택하세요."))
    }
    let effort=text(&b["effort"]);
    if !matches!(effort,""|"auto") && !rows(&network::efforts(&server,model).await?["efforts"]).contains(&b["effort"]){
        return Err(bad("모델이 지원하는 추론 성능을 선택하세요."))
    }
    let cwd=if b["allowReadTools"]==true {
        network::base(text(&server["url"]),true)?;
        let sid=text(&b["sessionId"]).to_owned();
        let cwd=b["cwd"].clone();
        Some(spawn_blocking(move||folder(&sid,cwd)).await.map_err(|_|IO)??)
    }else{None};
    let label=text(&server["label"]);
    let label=if label.is_empty(){text(&server["id"])}else{label};
    let model=json!(model);
    if effort.is_empty(){b["effort"]=json!("auto")}
    b["model"]=model;
    b["account"]=server["id"].clone();
    Ok(Some(Target{cwd,label:label.to_owned()}))
}

fn folder(sid:&str,cwd:V)->Result<String>{
    use crate::history::{resume_source,policy,gemini};
    if sid.is_empty(){return config::folder(&cwd)}
    if policy::archived().ok_or(IO)?.contains(sid){return Err(MISSING)}
    let root=if sid.starts_with("chat-"){
        disk::visible(sid)?.1["cwd"].clone()
    }else if gemini::valid(sid){
        let q=Params::from([("id".into(),sid.to_owned())]);
        let source=gemini::read(&q,false,false).ok_or(MISSING)?;
        if source["hidden"]==true{return Err(MISSING)}
        source["cwd"].clone()
    }else{json!(resume_source(sid).ok_or(MISSING)?.1)};
    config::folder(&root)
}

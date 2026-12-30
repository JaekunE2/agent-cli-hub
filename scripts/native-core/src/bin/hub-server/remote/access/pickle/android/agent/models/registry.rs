use super::*;
fn valid(name:&str)->bool{
    name.len()<=100&&!name.starts_with('-')&&!name.contains("..")&&
        name.bytes().all(|v|v.is_ascii_alphanumeric()||b"._:/-".contains(&v))
}
pub(in super::super) fn catalog(cfg:&V,hub:&V)->V{
    let mut out=json!({});
    let llm=&hub["llm"];
    if !text(&llm["url"]).is_empty(){
        let model=llm.get("visionModel").unwrap_or(&llm["model"]);
        out["local"]=json!({"url":llm["url"],"kind":"ollama","model":model});
        if let Some(fast)=llm["fastModel"].as_str(){
            out["local-fast"]=json!({"url":llm["url"],"kind":"ollama","model":model,"textModel":fast});
        }
    }
    out["codex"]=json!({"kind":"codex","model":text(&hub["gpt"]["model"])});
    if let Some(entries)=cfg["backends"].as_object(){
        for (id,d) in entries{
            if !device::id(id)||!matches!(text(&d["kind"]),"ollama"|"openai"|"codex"){continue}
            out[id]=json!({"kind":d["kind"],"model":text(&d["model"]),"url":text(&d["url"]),
                "textModel":text(&d["textModel"]),"effort":text(&d["effort"])})
        }
    }
    out
}
pub(in super::super) fn choose(set:&V,cfg:&V,b:&V,remote:bool)->Result<V>{
    let default=if set["local"].is_object(){"local"}else{"codex"};
    let id=b["backend"].as_str().or_else(||cfg["backend"].as_str()).unwrap_or(default);
    let mut d=set.get(id).filter(|v|v.is_object()).cloned().ok_or(INVALID)?;
    d["id"]=id.into();
    let external=d["kind"]!="ollama";
    if external&&(remote||b["confirmExternal"]!=true||cfg["allowExternal"]!=true){return Err(DENY)}
    if let Some(name)=b["model"].as_str(){
        if name.is_empty()||!valid(name)||remote{return Err(INVALID)}
        d["model"]=name.into();d["textModel"]=V::Null;
    }
    if !valid(text(&d["model"]))||!valid(text(&d["textModel"]))||d["kind"]!="codex"&&text(&d["model"]).is_empty(){
        return Err(INVALID)
    }
    d["external"]=external.into();
    Ok(d)
}

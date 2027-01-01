use super::*;
use crate::local_llm::{registry,network};

fn servers()->impl Iterator<Item=(V,String)>{
    registry::servers().unwrap_or_default().into_iter().filter_map(|mut v|{
        let id=s(&v,"id");
        if !valid(id)||crate::redaction::clean(id,"")!=id{return None}
        let url=network::base(s(&v,"url"),true).ok()?;
        let models=v["models"].as_array_mut()?;
        models.retain(|m|m.as_str().is_some_and(|name|!name.is_empty()&&name.len()<=120&&
            name.bytes().all(|c|c.is_ascii_alphanumeric()||b"._:/+-[]".contains(&c))&&crate::redaction::clean(name,"")==name));
        if models.is_empty(){return None}
        let row=json!({"id":v["id"],"label":crate::redaction::clean(s(&v,"label"),""),"models":v["models"]});
        Some((row,hash(&url)))
    })
}
pub(super) fn list()->Vec<V>{servers().map(|(row,_)|row).collect()}

pub(super) fn target(cfg:&V)->R<V>{
    let agent=s(cfg,"cli");
    if agent.is_empty(){return Err((Code::BAD_REQUEST,"검토할 CLI 또는 등록 API를 선택하고 저장하세요."))}
    if agent!="local"{return Ok(json!({"agent":agent,"account":"default","model":cfg["model"]}))}
    let invalid=(Code::BAD_REQUEST,"등록된 내부 API 서버와 모델을 확인하세요.");
    let (row,endpoint)=servers().find(|(row,_)|row["id"]==cfg["serverId"]).ok_or(invalid)?;
    if !row["models"].as_array().is_some_and(|m|m.contains(&cfg["model"])){return Err(invalid)}
    Ok(json!({"agent":"local","serverId":row["id"],"label":row["label"],"model":cfg["model"],
        "candidateEndpoint":endpoint}))
}

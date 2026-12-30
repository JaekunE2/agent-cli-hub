use super::*;

pub(super) fn select<'a>(a:&'a Args,cfg:&'a V,agent:bool)->Result<&'a str>{
    let default=if agent{["agentModel","agentModel"]}else if a.has("fast"){
        ["fastModel","model"]
    }else{["model","model"]};
    let name=if a.has("model"){a.need("model")?}
    else{default.iter().map(|k|text(&cfg[*k])).find(|s|!s.is_empty())
        .unwrap_or(if agent{"qwen3-coder:30b"}else{"qwen3.8:27b"})};
    if name.len()>256||name.chars().any(char::is_control){return Err("모델 이름을 확인하세요.".into())}
    Ok(name)
}

pub(super) fn think(a:&Args,model:&str,can:bool,agent:bool)->Result<V>{
    if a.has("think")&&a.has("no-think"){return Err("--think와 --no-think를 함께 지정할 수 없습니다.".into())}
    if !can{return Ok(V::Null)}
    if a.has("no-think"){return Ok(json!(false))}
    if a.has("think"){return Ok(if agent{json!("medium")}else{json!(true)})}
    let name=model.to_ascii_lowercase();
    let qwen=name.strip_prefix("qwen/").unwrap_or(&name).split([':', '/', '-']).next()==Some("qwen4");
    Ok(if qwen{json!("low")}else{json!(!agent)})
}

pub(super) async fn list_all(server:&network::Endpoint,a:&Args)->Result<()>{
    let (ps,tags)=tokio::try_join!(server.fetch("/api/ps",None),server.fetch("/api/tags",None))?;
    let mut models=vec![];
    for m in tags["models"].as_array().ok_or("모델 목록을 확인하세요.")?{
        let name=text(&m["name"]);
        if name.is_empty()||name.len()>256||name.chars().any(char::is_control){continue}
        let loaded=list(&ps["models"]).iter().any(|p|p["name"]==name);
        let size=m["size"].as_u64().unwrap_or_default();
        let warning=["abliterat","uncensor"].iter().any(|s|name.to_lowercase().contains(*s));
        if !a.has("json"){
            println!("{}  {name:<36} {:.1}GB{}",if loaded{"● loaded"}else{"        "},
                size as f64/1e9,if warning{" ⚠ 가드레일 없음"}else{""});
        }
        models.push(json!({"name":name,"loaded":loaded,"size":size,"warning":warning}));
    }
    if a.has("json"){print(&V::Array(models))}
    Ok(())
}

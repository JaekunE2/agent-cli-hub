use super::*;
const ALL:[&str;4]=["claude","codex","agy","gflow"];
fn agents(raw:&V,limit:usize)->Vec<String>{
    let mut out=vec![];
    for id in rows(raw){
        let name=text(id).to_ascii_lowercase();
        if ALL[..limit].contains(&name.as_str())&&!out.contains(&name){out.push(name)}
    }
    out
}
fn cap(v:&V,base:i64,max:i64)->i64{v.as_i64().unwrap_or(base).clamp(1,max)}
fn mode(v:&V)->Option<&str>{v.as_str().filter(|v|["off","confirm","auto"].contains(v))}
pub(super) fn clean(src:&V)->V{
    let mut cfg=json!({"mode":mode(&src["mode"]).unwrap_or("confirm"),"maxDepth":1,
        "maxCallsPerSession":cap(&src["maxCallsPerSession"],3,20),
        "maxCallsPerDay":cap(&src["maxCallsPerDay"],30,500),"redactSecrets":src["redactSecrets"]!=false,
        "allowedAgents":ALL,"defaults":{"before":"codex","after":"claude","ask":"codex","compare":["claude","codex"]}});
    if src["allowedAgents"].is_array(){cfg["allowedAgents"]=json!(agents(&src["allowedAgents"],4))}
    let relay=&src["relay"];
    if let Some(v)=mode(&relay["mode"]).filter(|_|relay["allowedAgents"].is_array()){
        cfg["relay"]=json!({"mode":v,"allowedAgents":agents(&relay["allowedAgents"],3)})
    }
    for k in ["accounts","models","efforts"]{
        for name in ALL{
            cfg[k][name]=json!(text(&src[k][name]).trim().chars().take(120).collect::<String>());
        }
    }
    for k in ["before","after","ask"]{
        let value=text(&src["defaults"][k]).to_ascii_lowercase();
        if ALL.contains(&value.as_str()){cfg["defaults"][k]=json!(value)}
    }
    let pair=agents(&src["defaults"]["compare"],3);
    if pair.len()>=2{cfg["defaults"]["compare"]=json!(&pair[..2])}
    cfg["afterApi"]=V::Array(rows(&src["afterApi"]).iter().take(8).filter_map(|v|{
        let id=v["serverId"].as_str()?;
        let model=v["model"].as_str()?;
        (id.len()<=100&&model.len()<=200).then(||json!({"serverId":id,"model":model}))
    }).collect());
    cfg
}

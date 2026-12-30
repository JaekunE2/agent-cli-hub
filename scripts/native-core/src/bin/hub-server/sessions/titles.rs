use super::*;
const PATH:&str=".branches.json";
fn slot(t:&V)->String{format!("term:{}:{}",text(&t["id"]),t["startedAt"])}
fn save(id:&str,name:&str,alias:Option<&str>)->Result<()>{
    let file=disk::File::open(PATH)?;
    let mut data=file.read()?.unwrap_or_else(||json!({"branches":[],"titles":{},"msgEdits":{}}));
    if !data.is_object(){return Err(IO)}
    if data.get("titles").is_none(){data["titles"]=json!({})}
    let titles=data["titles"].as_object_mut().ok_or(IO)?;
    if let Some(old)=alias{
        if let Some(value)=titles.remove(old){titles.entry(id).or_insert(value);}else{return Ok(())}
        if let Some(branches)=data["branches"].as_array_mut(){
            for item in branches{
                if item["childSessionId"].is_null()&&item["parentSessionId"]!=id&&
                    old==format!("term:{}:{}",text(&item["termId"]),item["startedAt"]){
                    item["childSessionId"]=id.into()
                }
            }
        }
    }else{
        let mut value=json!({"title":name});
        if let Some(prev)=titles.get(id).and_then(|v|v.as_str().or_else(||v["clearedTitle"].as_str())){
            value["clearedTitle"]=json!(prev);
        }
        titles.insert(id.into(),value);
    }
    file.save(&data)?;
    policy::invalidate(PATH);
    Ok(())
}
pub(super) fn promote(term:&str,started:u64,sid:&str)->Result<()>{
    let alias=format!("term:{term}:{started}");
    if let Some(data)=policy::load(PATH).filter(|v|!v["titles"][&alias].is_null()){
        drop(data);
        save(sid,"",Some(&alias))?;
    }
    Ok(())
}
pub(super) fn apply(body:&mut V){
    let Some(data)=policy::load(PATH)else{return};
    let Some(map)=data["titles"].as_object().filter(|o|!o.is_empty())else{return};
    let Some(terms)=body["terms"].as_array_mut()else{return};
    for t in terms{
        let Some(v)=map.get(text(&t["sessionId"])).or_else(||map.get(&slot(t)))else{continue};
        if let Some(name)=policy::custom(v){
            t["customTitle"]=json!(name);
            t["title"]=json!(name);
        }else if let Some(fields)=t.as_object_mut(){fields.remove("customTitle");}
    }
}
mod change;
pub(super) use change::rename;

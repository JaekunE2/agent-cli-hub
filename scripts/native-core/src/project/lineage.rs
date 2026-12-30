use super::*;

pub fn parents(b:&V,c:&V)->io::Result<Vec<V>>{
    let kind=val(&b["kind"]);
    if !matches!(kind,"derived"|"synthesis"){return Ok(vec![])}
    let all=registry::list(c)?;
    let mut out=vec![];
    let mut seen=std::collections::HashSet::new();
    for slug in b["parents"].as_array().into_iter().flatten().filter_map(V::as_str){
        if seen.insert(slug){
            let parent=all.iter().find(|p|p["state"]["slug"]==slug).ok_or_else(||err("기반 연구를 찾을 수 없습니다"))?;
            let children=&parent["state"]["children"];
            if !children.is_null()&&!children.is_array(){return Err(err("invalid children"))}
            out.push(parent.clone());
        }
    }
    if kind=="derived"&&out.len()!=1{return Err(err("파생 연구는 기반 연구 1개를 지정해야 합니다"))}
    if kind=="synthesis"&&out.len()<2{return Err(err("종합 논문은 기반 연구를 2개 이상 지정해야 합니다"))}
    Ok(out)
}
pub fn info(b:&V,parents:&[V])->V{
    if parents.is_empty(){return V::Null}
    let list:Vec<_>=parents.iter().map(|p|{
        let s=&p["state"];
        json!({"slug":s["slug"],"name":s["project"],"dir":p["dir"],"result":s["result"]})
    }).collect();
    json!({"kind":b["kind"],"parents":list})
}
pub fn add_child(parent:&V,slug:&str)->io::Result<()>{
    let file=Path::new(val(&parent["dir"])).join("research/state.json");
    for _ in 0..3{
        let prev=object(&file)?;
        if prev["slug"]!=parent["state"]["slug"]{break}
        let mut updated=prev.clone();
        if updated["children"].is_null(){updated["children"]=json!([])}
        let children=updated["children"].as_array_mut().ok_or_else(||err("invalid children"))?;
        if children.iter().any(|id|id==slug){return Ok(())}
        children.push(json!(slug));
        if replace(&file,&prev,&updated)?{return Ok(())}
    }
    Err(err("프로젝트 생성 후 기반 연구 연결 중 충돌이 발생했습니다"))
}

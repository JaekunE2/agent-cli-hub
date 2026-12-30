use super::*;
pub(in crate::projects::compare) fn choose(catalog:&V,id:&V,extra:&V)->Checked<V>{
    let mut target=rows(&catalog["options"]).iter().find(|t|t["id"]==*id).ok_or_else(bad)?.clone();
    if !extra.is_null()&&!extra.is_object(){return Err(bad())}
    let account=&extra["account"];
    if !account.is_null()&&account!=""&&account!="default"{
        let options=&catalog["accounts"][s(&target["cli"])];
        if !rows(options).iter().any(|v|v["id"]==*account){return Err(bad())}
        target["accountId"]=account.clone();
    }
    if target["cli"]=="local"{
        target["candidateEndpoint"]=catalog["endpoints"][s(&target["accountId"])].clone();
    }
    let direction=&extra["direction"];
    if !direction.is_null()&&!direction.is_string()||s(direction).chars().count()>500{return Err(bad())}
    target["direction"]=json!(s(direction).trim());
    Ok(target)
}
pub(in crate::projects::compare) fn initial(catalog:&V,input:&V)->Checked<Vec<V>>{
    let ids=rows(&input["candidates"]);
    let extras=&input["variants"];
    if !(2..=3).contains(&ids.len())||!extras.is_null()&&extras.as_array().is_none_or(|a|a.len()>ids.len()){return Err(bad())}
    let mut list=Vec::<V>::new();
    for (i,id) in ids.iter().enumerate(){
        let t=choose(catalog,id,&extras[i])?;
        if list.iter().any(|o|o["id"]==*id&&t["accountId"]==o["accountId"]&&
            (t["direction"]==""||o["direction"]==""||t["direction"]==o["direction"])){
            return Err(err(StatusCode::BAD_REQUEST,"같은 모델과 계정으로 비교할 때는 후보마다 다른 지시를 입력하세요."))
        }
        list.push(t)
    }
    Ok(list)
}

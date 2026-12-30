use super::*;
use crate::projects::details::verification;
pub(super) fn version<'a>(p:&'a V,num:&str)->Result<&'a V>{
    rows(&p["versions"]).iter().find(|v|v["number"]==num)
        .ok_or_else(||fail(StatusCode::NOT_FOUND,"프로젝트 버전을 찾을 수 없습니다."))
}
fn checks(p:&V,number:Option<&str>)->HashMap<String,Vec<V>>{
    let mut grouped=HashMap::<String,Vec<V>>::new();
    let mut result=HashMap::<String,Vec<V>>::new();
    let all=crate::history::policy::load("data/verification-runs.json").unwrap_or_default();
    if let Some(list)=all.as_array(){
        for r in list.iter().filter(|r|r["project"]==p["id"]&&r["kind"]=="behavior"){
            grouped.entry(text(&r["task"]).into()).or_default().push(r.clone())
        }
    }
    for t in rows(&p["tasks"]){
        let num=text(&t["version"]);
        if number.is_some_and(|v|v!=num){continue}
        let runs=grouped.get(text(&t["id"])).map_or(&[][..],Vec::as_slice);
        let v=verification::report(p,t,true,runs);
        let state=v.as_ref().and_then(|v|v["behavior"].as_str()).unwrap_or("unknown");
        result.entry(num.into()).or_default().push(json!({"id":t["id"],"status":state}))
    }
    result
}
pub(super) fn one(p:&V,num:&str,at:i64,relay:bool)->V{
    json!({"revision":p["revision"],"checks":checks(p,Some(num)).remove(num).unwrap_or_default(),
        "confirmedAt":at,"local":!relay})
}
pub(in crate::projects) fn read(p:&V,q:&Params,relay:bool)->Result<V>{
    let cache=records(p).ok().map(|v|v.1);
    if q.get("summary").is_some_and(|s|s=="1"){
        let mut data=checks(p,None);
        let mut versions=vec![];
        for v in rows(&p["versions"]){
            let num=text(&v["number"]);
            let mut item=json!({"number":num,"confirmedAt":cache.as_ref().map(|r|at(r,v)),
                "pass":0,"fail":0,"unknown":0,"running":0});
            for t in data.remove(num).unwrap_or_default(){
                let k=text(&t["status"]);
                item[k]=json!(item[k].as_u64().unwrap_or(0)+1)
            }
            versions.push(item)
        }
        return Ok(json!({"revision":p["revision"],"versions":versions}))
    }
    let num=q.get("version").ok_or_else(invalid)?;
    let v=version(p,num)?;
    let mut view=one(p,num,cache.as_ref().map_or(0,|r|at(r,v)),relay);
    if cache.is_none(){view["warning"]=storage().1.0["error"].clone()}
    Ok(view)
}

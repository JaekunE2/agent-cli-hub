use super::*;

fn valid(v:&V)->Option<V>{
    let n=v["observed"].as_u64()?;
    if n==0||v["active"].as_u64()?.checked_add(v["done"].as_u64()?)?>n||v["peak"].as_u64()?>n{return None}
    Some(pick(v,"observed active done peak"))
}
pub(in crate::projects) fn restore(t:&mut V,src:&V){
    if src.get("nativeActivityAt").is_some()&&src["nativeActivityAt"]!=src["lastRun"]["startedAt"]{return}
    if let Some(data)=valid(&src["nativeActivity"]){t["nativeActivity"]=data}
}
pub(in crate::projects) fn observe(t:&mut V){
    let run=&t["lastRun"];
    if let (Some(sid),Some(agent),Some(at))=(t["lastSessionId"].as_str(),run["agent"].as_str(),run["startedAt"].as_u64()){
        if let Some(data)=crate::history::extras::native_activity::read(sid,agent,at){
            t["nativeActivityAt"]=json!(at);
            t["nativeActivity"]=data;
        }
    }
}
pub(super) fn overlay(p:&mut V){
    if p["nativeChecks"]!=true{return}
    let Some(tasks)=p["tasks"].as_array_mut()else{return};
    for t in tasks{
        if t["stage"]!="doing"||t["reviewPaused"]==true||!t["lastRun"]["termId"].is_string(){continue}
        observe(t);
        t.as_object_mut().unwrap().remove("nativeActivityAt");
    }
}

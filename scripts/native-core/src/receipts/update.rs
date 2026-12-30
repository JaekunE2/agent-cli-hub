use super::*;
fn mark(data:&mut V,k:String,at:u64){
    let manual=format!("unread:{k}");
    if ts(&data[&manual])<=at{data.as_object_mut().unwrap().remove(&manual);}
    if ts(&data[&k])<at{data[k]=json!(at)}
}
fn record(data:&mut V,t:&V,at:u64){
    if !id(t).is_empty(){mark(data,format!("term:{}",id(t)),at)}
    if valid(sid(t)){mark(data,format!("sid:{}",sid(t)),at)}
}
pub fn merge(old:&V,terms:&[V],event:&V)->V{
    let mut data=old.clone();
    if event["all"]==true{
        for t in terms.iter().filter(|t|t["exited"].is_null()){record(&mut data,t,ts(&event["at"]))}
    }else if let Some(rows)=event["items"].as_array(){
        for t in rows{record(&mut data,t,ts(&t["at"]))}
    }else if ts(&event["manual"])>0{
        data[format!("unread:{}",key(event))]=event["manual"].clone();
    }else{record(&mut data,event,ts(&event["at"]))}
    if data==*old{return data}
    let mut active=HashSet::new();
    for t in terms.iter().filter(|t|t["exited"].is_null()){
        active.insert(key(t));
        active.insert(format!("unread:{}",key(t)));
    }
    let mut entries=data.as_object().unwrap().iter().collect::<Vec<_>>();
    entries.sort_by_key(|(k,v)|(old[*k]==**v,!active.contains(*k)));
    let limit=400.max(terms.len()*3);
    V::Object(entries.into_iter().take(limit).map(|(k,v)|(k.clone(),v.clone())).collect())
}

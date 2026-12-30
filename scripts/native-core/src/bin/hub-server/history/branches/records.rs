use super::*;
use crate::history::policy;
const FILE:&str=".branches.json";
use crate::sessions::{WRITE,disk};
fn change(f:impl FnOnce(&mut V)->Option<()>)->Option<()>{
    let _guard=WRITE.write().ok()?;
    let file=disk::File::open(FILE).ok()?;
    let mut data=file.read().ok()?.unwrap_or_else(||json!({}));
    for (name,array) in [("branches",true),("titles",false),("msgEdits",false)]{
        if data.as_object()?.get(name).is_none(){data[name]=if array{json!([])}else{json!({})}}
        if !(if array{data[name].is_array()}else{data[name].is_object()}){return None}
    }
    f(&mut data)?;
    file.save(&data).ok()?;
    policy::invalidate(FILE);
    Some(())
}
pub(super) fn edit(s:&Snapshot,q:&Input,overlay:bool)->Option<()>{
    if !overlay&&policy::load(FILE)?["msgEdits"][&q.id].is_null(){return Some(())}
    change(|data|{
        let map=&mut data["msgEdits"][&q.id];
        if map.is_null(){*map=json!({})}
        let entries=map.as_object_mut()?;
        if overlay{
            entries.insert(s.index.to_string(),json!({"text":q.request,"updatedAt":crate::usage::millis()}));
        }else if q.mode=="rewind-edit"{
            entries.retain(|k,_|k.parse::<usize>().is_ok_and(|n|n<s.index));
        }else{entries.remove(&s.index.to_string());}
        Some(())
    })
}
pub(super) fn add(item:&V)->Option<()>{
    change(|data|{
        let list=data["branches"].as_array_mut()?;
        list.push(item.clone());
        if list.len()>500{list.drain(..list.len()-500);}
        let alias=format!("term:{}:{}",text(&item["termId"]),item["startedAt"]);
        let key=item["childSessionId"].as_str().unwrap_or(&alias);
        data["titles"].as_object_mut()?.entry(key).or_insert_with(||item["branchTitle"].clone());
        Some(())
    })?;
    let key=format!("sid:{}",text(&item["parentSessionId"]));
    if let Some(group)=policy::load("session-groups.json")?["assignments"][&key].as_str(){
        let to=item["childSessionId"].as_str().map(|id|format!("sid:{id}"))
            .unwrap_or_else(||format!("term:{}",text(&item["termId"])));
        crate::sessions::assign_key(to,group).ok()?;
    }
    Some(())
}

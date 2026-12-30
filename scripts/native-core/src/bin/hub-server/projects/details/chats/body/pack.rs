use super::*;
use crate::sessions::disk::File as Disk;
pub(in crate::projects::details::chats) fn full(mut c:V)->Option<V>{
    if let Some(hash)=c.as_object_mut()?.remove("bodyRef"){
        let items=unpack(hash.as_str()?,16*1024*1024)?;
        let list=c["messages"].as_array_mut()?;
        if items.len()!=list.len(){return None}
        for (m,value) in list.iter_mut().zip(items){
            if !m.is_object(){return None}
            m["text"]=json!(value);
        }
    }
    c["messages"].as_array()?.iter().all(|m|m["text"].is_string()).then_some(c)
}
pub(in crate::projects::details::chats) fn save(mut c:V)->Option<V>{
    let list=c["messages"].as_array_mut()?;
    if list.iter().map(|m|text(&m["text"]).encode_utf16().count()).sum::<usize>()<16384{return Some(c)}
    let texts=V::Array(list.iter_mut().map(|m|m.as_object_mut()?.remove("text")).collect::<Option<_>>()?);
    let bytes=serde_json::to_vec(&texts).ok()?;
    if bytes.len()>16*1024*1024{return None}
    let hash=crate::hex(&Sha256::digest(&bytes));
    let file=Disk::open(format!("data/projects.json.chats/{hash}.json")).ok()?;
    if file.read().ok()?.is_none(){file.save(&texts).ok()?}
    if V::from(unpack(&hash,bytes.len())?)!=texts{return None}
    c["bodyRef"]=json!(hash);
    Some(c)
}
pub(in crate::projects::details::chats) fn release(key:&str,data:&V){
    if key.len()!=64||!key.bytes().all(|b|b.is_ascii_hexdigit()){return}
    for link in data["links"].as_object().into_iter().flatten().map(|(_,v)|v){
        for list in link["subChats"].as_object().into_iter().flatten().map(|(_,v)|v){
            if rows(list).iter().any(|c|c["bodyRef"]==key){return}
        }
    }
    if let Ok(f)=Disk::open(format!("data/projects.json.chats/{key}.json")){let _=f.remove();}
}

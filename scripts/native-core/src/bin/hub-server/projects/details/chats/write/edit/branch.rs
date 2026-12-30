use super::*;

pub(in crate::projects::details::chats::write) fn make(list:&mut Vec<V>,i:Option<usize>,b:&V,stage:Option<(&str,&V)>)->Checked<(String,Option<Run>)>{
    let mut c=body::pack::full(list[i.ok_or_else(missing)?].clone()).ok_or_else(failed)?;
    let branch=&b["branchFrom"];
    if (branch["isolated"]==true)!=stage.is_some(){return Err(invalid())}
    let n=branch["index"].as_u64().ok_or_else(invalid)? as usize;
    let edit=branch["edit"]==true;
    let msgs=c["messages"].as_array_mut().ok_or_else(failed)?;
    let m=msgs.get(n).ok_or_else(conflict)?;
    if !m["ts"].is_string()||m["ts"]!=branch["ts"]||!m["error"].is_null()||edit&&m["role"]!="user"{return Err(conflict())}
    msgs.truncate(n+usize::from(!edit));
    for m in msgs{m.as_object_mut().ok_or_else(failed)?.remove("turn");}
    let id=if let Some((id,meta))=stage{
        c["isolation"]=meta.clone();
        c["cwd"]=meta["workspace"].clone();
        id.to_owned()
    }else{key()?};
    c["id"]=json!(id);
    let label=if edit{"수정"}else{"분기"};
    c["title"]=json!(format!("{} · {label}",text(&c["title"]).chars().take(105).collect::<String>()));
    c["sessionId"]=json!("");
    c["createdAt"]=json!(now());
    c["updatedAt"]=json!(now());
    if c["isolation"]["closed"]==true{c["isolation"]=V::Null;c["cwd"]=V::Null}
    list.push(body::pack::save(c).ok_or_else(failed)?);
    Ok((id,None))
}

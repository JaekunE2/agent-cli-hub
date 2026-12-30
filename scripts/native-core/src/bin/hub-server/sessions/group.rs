use super::*;
mod move_row;
mod edit;
pub(super) use move_row::order;
pub(crate) use edit::resources;
pub(super) fn read()->Result<(disk::File,V)>{
    let f=disk::File::open(GROUPS)?;
    let mut data=f.read()?.unwrap_or_else(||json!({"version":1,"groups":[]}));
    if !data["groups"].is_array()||data.get("version").is_some_and(|v|v!=1){return Err(IO)}
    for k in ["assignments","groupOrders"]{
        if data.get(k).is_none(){data[k]=json!({})}
        if !data[k].is_object(){return Err(IO)}
    }
    Ok((f,data))
}
pub(super) fn save(f:&disk::File,data:&V)->Result<()>{
    f.save(data)?;
    policy::invalidate(GROUPS);
    Ok(())
}
pub(crate) fn assign_chat(id:&str,group:&str)->Result<()>{
    assign_key(format!("sid:{id}"),group)
}
pub(crate) fn assign_key(key:String,group:&str)->Result<()>{
    if group.is_empty(){return Ok(())}
    let _lock=WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=read()?;
    if !list(&data["groups"]).iter().any(|g|g["id"]==group){return Ok(())}
    if !session(&key){return Err(INVALID)}
    if data["assignments"][&key].is_string(){return Ok(())}
    summary::build(&data,false)?;
    data["assignments"][key]=json!(group);
    save(&f,&data)
}
pub(super) fn handle(input:Option<&V>,terms:&[V],remote:bool)->Result<V>{
    let Some(b)=input else{return Ok(json!({"ok":true,"sessionGroups":summary::cached(remote)?.1}))};
    let (file,mut data)=read()?;
    let action=text(&b["action"]);
    let removed=if action=="delete"{
        list(&data["groups"]).iter().find(|g|g["id"]==b["id"])
            .and_then(|g|g["wikiRef"].as_str()).map(String::from)
    }else{None};
    let mut result=json!({"ok":true});
    let changed=match action{
        "create"=>{
            let id=format!("grp_{}",&crate::auth::random().map_err(|_|IO)?[..8]);
            let rows=data["groups"].as_array_mut().ok_or(IO)?;
            if rows.iter().any(|g|g["id"]==id){return Err(CONFLICT)}
            rows.push(edit::new(b,&id,rows.len())?);
            if !list(&b["keys"]).is_empty(){move_row::assign(&mut data,b,Some(&id),terms)?}
            Some(id)
        }
        "assign"|"move-session"=>{
            move_row::assign(&mut data,b,None,terms)?;
            None
        }
        "reorder-groups"=>{
            let rows=data["groups"].as_array_mut().ok_or(IO)?;
            let mut rank=HashMap::new();
            for (i,k) in list(&b["order"]).iter().enumerate(){rank.entry(text(k)).or_insert(i);}
            rows.sort_by_key(|g|rank.get(text(&g["id"])).copied().unwrap_or(usize::MAX));
            None
        }
        _=>edit::existing(&mut data,b,remote)?
    };
    let view=summary::build(&data,remote)?;
    if let Some(id)=changed{
        result["group"]=list(&view["groups"]).iter().find(|g|g["id"]==id).ok_or(IO)?.clone();
    }
    result["sessionGroups"]=view;
    save(&file,&data)?;
    if let Some(key)=removed{wiki::discard(&data,text(&b["id"]),&key)}
    Ok(result)
}

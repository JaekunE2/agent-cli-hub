use super::*;
pub(in crate::sessions) fn order<'a>(items:impl Iterator<Item=&'a V>)->V{
    let mut seen=HashSet::new();
    V::Array(items.filter(|v|session(text(v))&&seen.insert(text(v))).take(300).cloned().collect())
}
pub(super) fn assign(data:&mut V,b:&V,new:Option<&str>,terms:&[V])->Result<()>{
    let action=text(&b["action"]);
    let group=new.unwrap_or_else(||text(&b["groupId"]).trim());
    let change=new.is_some()||action=="assign"||b.get("groupId").is_some();
    let bucket=if change{group}else{text(&b["bucket"]).trim()};
    if !bucket.is_empty()&&!(!change&&bucket=="_ungrouped")&&
        !list(&data["groups"]).iter().any(|g|g["id"]==bucket){return Err(NOT_FOUND)}
    if change&&new.is_none()&&b.get("groupId").is_some_and(|g|!g.is_null()&&!g.is_string()){return Err(INVALID)}
    let bucket=if bucket.is_empty(){"_ungrouped"}else{bucket};
    let keys=favorites::keys(b,terms,false)?;
    let moved=keys.iter().map(String::as_str).collect::<HashSet<_>>();
    if change{
        let map=data["assignments"].as_object_mut().ok_or(IO)?;
        for k in &keys{
            if group.is_empty(){map.remove(k);}else{map.insert(k.clone(),json!(group));}
        }
        for (id,rows) in data["groupOrders"].as_object_mut().ok_or(IO)?{
            if id!=bucket{
                rows.as_array_mut().ok_or(IO)?.retain(|v|!moved.contains(text(v)));
            }
        }
    }
    if action=="move-session"{
        let prev=list(&data["groupOrders"][bucket]);
        let next=list(&b["order"]);
        data["groupOrders"][bucket]=if next.is_empty(){
            order(std::iter::once(&json!(keys[0])).chain(prev.iter().filter(|v|!moved.contains(text(v)))))
        }else{
            order(next.iter().chain(prev.iter()))
        };
    }
    Ok(())
}
